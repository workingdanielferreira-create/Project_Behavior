'use strict';
/* Fill 3D (Mr D 2026-12-26): "Water fill: fill any holes or opening with water, the more water-filled the more water placed."

   The Asset painter's Water filler brush (`water:fill`), shared by World Studio 3D and the game. Load it after js/world3d.js,
   js/cave3d.js, js/cover3d.js and js/flow3d.js (it patches World3D.World).

   Every pour is a paint dab that holds an AMOUNT of water, not a shape: {a: 'water:fill', u (where), h (height it was poured
   at), v (m³), k, z}. solve() lets it find its place each time the world is built: from where it was poured it runs down to
   the lowest spot, and rises from there, level, to as high as that much water reaches (a flood fill over cells of about
   .75 m, always taking the lowest cell on the edge next). At the brim the rest runs over into the next hollow; two hollows
   that brim into each other become one. So digging the hole deeper later lowers the water, and pouring more raises it.
   Holes, valleys, craters of the generator, gorges, shafts, painted tunnels and caverns (js/cave3d.js: up to the vault) and
   what lies under a cover (js/cover3d.js) all count. A generated or painted lake can be topped up; the sea and running
   water keep their own level.
   Each hollow's water becomes an ordinary lake of world3d.js (waves, splashes, wading), with `fill` = its cells. */
const Fill3D = (function () {
const W3 = typeof World3D !== 'undefined' ? World3D : null, P = W3 && W3.World.prototype, WP = () => typeof WorldPaint !== 'undefined' ? WorldPaint : null;
const V3 = () => new THREE.Vector3(), CELL = .75, MAX = 26000, THIN = .1, ID = 'water:fill', LAVA = 'water:lavafill';
const ASSET = {id: ID, label: 'Water filler', group: 'Land', kind: 'fill', lake: true, r: 4, w0: .25, note: 'Pours water into whatever is there: a hole, a valley, a gorge, a shaft, a tunnel. It runs to the lowest spot and rises level from there. The more you paint, or the longer you hold the button, the higher it gets, up to the brim; what is over runs on into the next hollow. Flat open ground holds no water.'};
if (typeof window !== 'undefined') (window.PAINT_EXTRA = window.PAINT_EXTRA || []).push(ASSET, Object.assign({}, ASSET, {id: LAVA, label: 'Lava filler', lava: true, note: 'Like the Water filler, but molten: pours lava into a hole, a gorge, a tunnel or a cavern. It burns whoever stands in it.'}));
const dabsOf = (w, L) => (L || (WP() ? WP().dabsOf(w.cfg, w.planetNo) : [])).filter(d => (d.a === ID || d.a === LAVA) && d.v > 0);
const has = w => dabsOf(w).length > 0;

/* ---------------------------------------------------------------- the cells: one grid for each stretch of the planet */
class Grid {
  constructor(w, c) { this.w = w; this.c = c.clone(); this.s = CELL; this.t1 = new THREE.Vector3(Math.abs(c.y) < .9 ? 0 : 1, Math.abs(c.y) < .9 ? 1 : 0, 0).cross(c).normalize(); this.t2 = V3().crossVectors(c, this.t1); this.at = new Map(); this.h = []; this.up = []; this.o = []; }
  unit(i, j) { const x = i * this.s, y = j * this.s, l = Math.hypot(x, y); if (l < 1e-6) return this.c.clone(); const a = l / this.w.R, k = Math.sin(a) / l; return this.c.clone().multiplyScalar(Math.cos(a)).addScaledVector(this.t1, x * k).addScaledVector(this.t2, y * k); }
  ij(u) { const x = u.dot(this.t1), y = u.dot(this.t2), l = Math.hypot(x, y); if (l < 1e-9) return [0, 0]; const k = Math.atan2(l, u.dot(this.c)) * this.w.R / l / this.s; return [Math.round(x * k), Math.round(y * k)]; }
  static key(i, j) { return (i + 4096) * 8192 + j + 4096; }
  // a spot has a surface cell a, and under a roof or a cover a floor cell b
  loc(i, j) { const K = Grid.key(i, j); let o = this.at.get(K); if (o !== undefined) return o; if (Math.hypot(i, j) * this.s > this.w.R * 1.8) { this.at.set(K, null); return null; }
    const u = this.unit(i, j), I = this.w.caveU ? this.w.caveU(u) : null; o = {i, j, a: -1, b: -1, cut: !!(I && !I.deck && I.top - I.floor > .3), roof: !!(I && I.roofed), deck: !!(I && I.deck)};
    const node = (h, up) => { this.h.push(h); this.up.push(up); this.o.push(o); return this.h.length - 1; };
    if (I) { const top = I.top, fl = I.floor, va = I.vault; o.a = node(o.roof ? top : fl, Infinity); if (o.roof) o.b = node(fl, I.deck ? Infinity : va);   // (a cover does not hold the water down: a lake under a lid keeps its level)
      } else o.a = node(this.w.hU(u), Infinity);
    this.at.set(K, o); return o; }
  next(k) { const o = this.o[k], low = k === o.b, out = []; for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const p = this.loc(o.i + x, o.j + y); if (!p) continue;
      if (!low) { out.push(p.a); if (p.b >= 0 && (o.cut || p.deck)) out.push(p.b); }
      else if (p.b >= 0) out.push(p.b); else if (p.cut || o.deck) out.push(p.a); }
    return out; }
  start(u, h) { const [i, j] = this.ij(u), o = this.loc(i, j); if (!o) return -1; return o.b >= 0 && (o.deck || h != null && Math.abs(h - this.h[o.b]) < Math.abs(h - this.h[o.a])) ? o.b : o.a; } }

/* ---------------------------------------------------------------- the water */
class Heap { constructor(h) { this.h = h; this.a = []; }
  push(k) { const a = this.a, h = this.h; let i = a.push(k) - 1; while (i) { const p = i - 1 >> 1; if (h[a[p]] <= h[k]) break; a[i] = a[p]; i = p; } a[i] = k; }
  pop() { const a = this.a, h = this.h, r = a[0], k = a.pop(), n = a.length; if (n) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= n) break; if (c + 1 < n && h[a[c + 1]] < h[a[c]]) c++; if (h[a[c]] >= h[k]) break; a[i] = a[c]; i = c; } a[i] = k; } return r; }
  get top() { return this.a.length ? this.a[0] : -1; } }
class Pool { constructor(g) { this.g = g; this.cells = []; this.level = -Infinity; this.vol = 0; this.edge = new Heap(g.h); this.dabs = new Set(); this.brim = false; this.capped = 0; }
  add(k, own) { own.set(k, this); this.cells.push(k); if (this.g.up[k] < Infinity) this.capped++; this.level = Math.max(this.level, this.g.h[k]); for (const n of this.g.next(k)) if (own.get(n) !== this && !this.g.seen.has(n * MAX2 + this.id)) { this.g.seen.add(n * MAX2 + this.id); this.edge.push(n); } }
  // square metres of open surface at level L
  area(L) { let n = this.cells.length; if (this.capped) for (const k of this.cells) if (this.g.up[k] <= L) n--; return Math.max(1, n) * this.g.s * this.g.s; } }
const MAX2 = 1024; let Fill_set = null;
// downhill from cell k: the lowest spot, or the water it runs into
function down(g, k, own) { for (let n = 0; n < 4000; n++) { if (own.get(k)) return k; let b = k; for (const q of g.next(k)) if (g.h[q] < g.h[b] - 1e-6) b = q; if (b === k) return k; k = b; } return k; }
/* pour v m³ at cell k. own = cell -> Pool. Returns how much found a place */
function pour(w, g, k, v, own, pools, tag) { let left = v, from = null, held = 0;
  for (let round = 0; round < 60 && left > 1e-4; round++) { k = down(g, k, own); let p = own.get(k); if (!p) { if (round && lakeAt(w, g, k)) return held;   // the rest runs into a lake that keeps its own level
      p = new Pool(g); p.id = g.ids++ % MAX2; pools.add(p); p.add(k, own); } p.dabs.add(tag);
    if (from && from !== p && p.over === from) {   // each brims into the other: one body of water from here on
      const [a, b] = from.cells.length > p.cells.length ? [from, p] : [p, from]; const lv = Math.max(a.level, b.level); pools.delete(b); for (const c of b.cells) { own.set(c, a); a.cells.push(c); if (g.up[c] < Infinity) a.capped++; for (const n of g.next(c)) if (!g.seen.has(n * MAX2 + a.id)) { g.seen.add(n * MAX2 + a.id); a.edge.push(n); } } b.dabs.forEach(d => a.dabs.add(d)); a.vol += b.vol; a.level = lv; a.over = null; a.brim = false; p = a; for (const q of pools) if (q.over === b) q.over = a; }
    from = p; let spill = -1;
    for (;;) { while (p.edge.top >= 0 && own.get(p.edge.top) === p) p.edge.pop(); const n = p.edge.top; if (n < 0 || p.cells.length >= MAX) { p.brim = p.full = true; return held; }
      const hn = g.h[n]; if (hn < p.level - 1e-4 || own.get(n)) { if (own.get(n) && hn > p.level) { const need = p.area(p.level) * (hn - p.level); if (need > left) { p.level += left / p.area(p.level); p.vol += left; held += left; left = 0; break; } p.level = hn; p.vol += need; held += need; left -= need; } spill = n; break; }
      const step = p.capped ? Math.min(.2, hn - p.level) : hn - p.level, need = p.area(p.level) * step; if (need >= left) { p.level += left / p.area(p.level); p.vol += left; held += left; left = 0; break; }
      p.level += step; p.vol += need; held += need; left -= need; if (p.level >= hn - 1e-6) { p.edge.pop(); p.add(n, own); } }
    if (left <= 1e-4) break; if (spill < 0) break; p.brim = true; const q = own.get(spill), t = q || own.get(down(g, spill, own)); p.over = t || null; k = spill;
    if (t === p) { p.edge.pop(); p.add(spill, own); p.over = null; } else if (t && t.over !== p && t.full) break; }
  return held; }
/* all the pours of world w (L = the dab list): {pools: [Pool ...], held: Map(z -> m³ that found a place)}. The grids are kept
   on the world (w._fg), so pouring on is quick */
const LAVAS = new Set();   // seeds of the lava pours (a pool with one in it is lava)
function solve(w, L) { const D = dabsOf(w, L); D.forEach(d => { if (d.a === LAVA) LAVAS.add(d.z); }); const G = w._fg = w._fg || [], out = {pools: [], held: new Map()}; G.forEach(g => { g.own = new Map(); g.pools = new Set(); g.seen = new Set(); g.ids = 0; });
  for (const d of D) { const u = V3().fromArray(d.u).normalize(); let g = G.find(q => q.c.angleTo(u) * w.R < Math.min(60, w.R * .8)); if (!g) { g = new Grid(w, u); g.own = new Map(); g.pools = new Set(); g.seen = new Set(); g.ids = 0; G.push(g); }
    const k = g.start(u, d.h); if (k < 0) continue; const at0 = down(g, k, g.own), lake = g.own.get(at0) ? null : lakeAt(w, g, at0);
    if (lake) { if (lake.kind === 'sea' || lake.run) { out.held.set(d.z, -1); continue; } if (!lake.topped) { lake.topped = true; pour(w, g, at0, lakeVol(w, g, at0, lake), g.own, g.pools, 0); } }
    out.held.set(d.z, pour(w, g, k, d.v, g.own, g.pools, d.z)); }
  for (const g of G) for (const p of g.pools) out.pools.push(p); return out; }
// the lake or sea (not ours) cell k lies in
const lakeAt = (w, g, k) => { const o = g.o[k], u = g.unit(o.i, o.j); let r = null; for (const b of w.waters) if (!b.fill && !b.topped && g.h[k] < b.full - .05 && (k === o.a || o.deck) && w._inB(b, u)) r = b; return r; };
function lakeVol(w, g, k, b) { const seen = new Set([k]), Q = [k]; let v = 0; while (Q.length && Q.length < MAX) { const q = Q.pop(); v += (Math.min(b.full, g.up[q]) - g.h[q]) * g.s * g.s; for (const n of g.next(q)) if (!seen.has(n) && g.h[n] < b.full) { seen.add(n); Q.push(n); } } return v; }

/* ---------------------------------------------------------------- as lakes of the world */
function body(w, p) { const g = p.g, s = g.s; let low = Infinity, dry = Infinity; for (const k of p.cells) low = Math.min(low, g.h[k]); let L = p.level;
  while (p.edge.top >= 0 && g.own.get(p.edge.top) === p) p.edge.pop(); if (p.edge.top >= 0) dry = g.h[p.edge.top];
  if (Math.max(dry, p.level) - L < .06) { L = Math.max(low, Math.max(dry, p.level) - .06); }   // a finger's breadth under the brim
  if (L - low < THIN) return null; const c = V3(), A = new Set(), B = new Set(), wet = new Set(), U = [];
  for (const k of p.cells) { if (g.h[k] >= L) continue; const o = g.o[k], K = Grid.key(o.i, o.j); wet.add(K); (k === o.b ? B : A).add(K); const u = g.unit(o.i, o.j); U.push(u); c.add(u); } if (!U.length) return null; if (c.lengthSq() < 1e-9) c.copy(U[0]); c.normalize();
  // the cells round it too: its edge runs into the bank
  const ring = T => { const out = new Set(T); for (const K of T) { const i = Math.floor(K / 8192) - 4096, j = K % 8192 - 4096; for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) out.add(Grid.key(i + x, j + y)); } return out; };
  let cap = 0; for (const u of U) cap = Math.max(cap, c.angleTo(u) * w.R); cap += s * 2;
  return {kind: 'lake', c, capM: cap, cosCap: Math.cos(Math.min(Math.PI, cap / w.R)), floor: low, full: L, amount: 1, shown: 1, vol: p.vol, painted: true, lava: [...p.dabs].some(z => LAVAS.has(z)), sizeK: Math.max(.35, Math.min(4, Math.sqrt(p.vol / 900))),
    fill: {g, A: ring(A), B: ring(B), wet, dabs: p.dabs, brim: p.brim, area: U.length * s * s}, geo: () => sheet(g, wet, L, c, p)}; }
// one level sheet over the wet cells, its rim one cell into the bank (unit vectors in the lake's own frame, world3d.js _buildWater)
function sheet(g, wet, L, c, p) { const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), c).invert(), pos = [], idx = [], at = new Map(), vert = (i, j) => { const K = Grid.key(i, j); let k = at.get(K); if (k === undefined) { const u = g.unit(i, j).applyQuaternion(q); k = pos.length / 3; pos.push(u.x, u.y, u.z); at.set(K, k); } return k; };
  // a dry corner may only stick out where the bank is higher than the water
  const ok = (i, j) => { if (wet.has(Grid.key(i, j))) return true; const o = g.loc(i, j); return !!o && (g.h[o.a] > L - .1 || o.b >= 0 && g.h[o.b] > L - .1); };
  const done = new Set(); for (const K of wet) { const i0 = Math.floor(K / 8192) - 4096, j0 = K % 8192 - 4096; for (const [i, j] of [[i0, j0], [i0 - 1, j0], [i0, j0 - 1], [i0 - 1, j0 - 1]]) { const Q = Grid.key(i, j); if (done.has(Q)) continue; done.add(Q); if (!ok(i, j) || !ok(i + 1, j) || !ok(i + 1, j + 1) || !ok(i, j + 1)) continue; const a = vert(i, j), b = vert(i + 1, j), d = vert(i + 1, j + 1), e = vert(i, j + 1); idx.push(a, b, d, a, d, e); } }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); G.setIndex(idx); return G; }

if (P) {
const _pw = P._planWater; P._planWater = function () { _pw.call(this); this.fillHeld = null; if (this._noPaint || !this.cfg.water || !this.cfg.water.enabled || !this.cfg.planet.enabled || !has(this)) return; this._fg = null; this._wBase = this.waters; set(this); };
// the bodies of the pours into w.waters (a topped-up lake gives way to the higher one)
function set(w, L) { w.waters = (w._wBase = w._wBase || w.waters.filter(b => !b.fill)).slice(); w.waters.forEach(b => { b.topped = false; }); const S = solve(w, L); w.fillHeld = S.held; const B = S.pools.map(p => body(w, p)).filter(Boolean); w.waters = w.waters.filter(b => !b.fill && !b.topped).concat(B); w.waterOn = w.waters.length > 0; return B; }
Fill_set = set;
const _in = P._inB; P._inB = function (b, u) { if (!b.fill) return _in.call(this, b, u); if (this._noFill || u.x * b.c.x + u.y * b.c.y + u.z * b.c.z < b.cosCap) return false; const [i, j] = b.fill.g.ij(u); return b.fill.A.has(Grid.key(i, j)); };
/* water of ours at u over ground of height h: under a roof or a cover the floor cells count, on top the surface cells */
const _wu = P.waterU; P.waterU = function (u, h) { if (!this.waterOn) return null; if (h == null) h = this.hU(u); this._noFill = true; let best; try { best = _wu.call(this, u, h); } finally { this._noFill = false; }
  let low = null; for (const b of this.waters) { if (!b.fill || b.shown <= .002 || u.x * b.c.x + u.y * b.c.y + u.z * b.c.z < b.cosCap * Math.hypot(u.x, u.y, u.z) - 1e-9) continue; const L = this.levelOf(b); if (h >= L || best && best.level >= L) continue;
    if (low === null) { const I = this.cvN ? this.caveU(u) : null; low = !!(I && I.roofed && h < I.top - 1); } const [i, j] = b.fill.g.ij(u); if (!(low ? b.fill.B : b.fill.A).has(Grid.key(i, j))) continue; best = {b, level: L, depth: L - h}; }
  return best; };
}
/* while the brush pours (js/assetpaint.js): the water as the list L has it now, without building the world again */
function refresh(w, L) { const old = w.waters.filter(b => b.fill), B = Fill_set(w, L); old.forEach(b => { w.root.remove(b.mesh); const i = w.geos.indexOf(b.mesh.geometry); if (i >= 0) w.geos.splice(i, 1); b.mesh.geometry.dispose(); b.mesh.material.dispose(); for (const k in w.mats) if (w.mats[k] === b.mesh.material) delete w.mats[k]; });
  if (!w.dropMesh) w._buildDrops(); B.forEach(b => { w._wn = (w._wn || 0) + 1; w._waterMesh(b, 'fill' + w._wn); }); w.waters.forEach(b => { if (b.mesh) b.mesh.visible = b.shown > .002; }); for (const m of w.root.children) if (m.userData.water && m.userData.water.kind === 'lake' && !w.waters.includes(m.userData.water)) m.visible = false; return B; }
return {ASSET, ID, has, solve, refresh};
})();
if (typeof window !== 'undefined') window.Fill3D = Fill3D;

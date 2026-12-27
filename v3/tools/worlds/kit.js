'use strict';
/* The planners' kit for the three hand-made planets (The Wild, The Drowned, The Burned). Runs in the World Studio 3D page
   (build.mjs loads it there), because it asks the real world code for heights, water and caves.
   A plan (wild.js, drowned.js, burned.js) is a list of named places and what stands there. Everything is written down by hand:
   where, how high, how wide, who lives there. The seeded numbers only decide the small things (a tree a little to the left).
   Same plan in = same planet out.
   PLACES are given as (bearing, metres from the start): bearing 0 = the way you look when you arrive, 90 = to your right.
   ORDER MATTERS, as with the brushes: land first, then w() (the ground as it is now), then things.  */
const WK = (() => {
const V3 = (x, y, z) => new THREE.Vector3(x, y, z), D2R = Math.PI / 180, f5 = u => [u.x, u.y, u.z].map(v => +v.toFixed(5));
class Plan {
  constructor(id, name, seed, cfg) { this.id = id; this.name = name; this.cfg = World3D.merge(cfg); this.cfg.planet.seed = seed; this.R = this.cfg.planet.radius_m; this.L = []; this.cast = {}; this.places = {}; let s0 = seed * 31 + 7; this.rnd = () => { s0 = s0 + 0x6D2B79F5 | 0; let t = Math.imul(s0 ^ s0 >>> 15, 1 | s0); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    this.k = seed * 1000; this.keep = []; this.solid = []; this.cfg.paint = {p1: this.L}; this._w = null; this.left = 0; this.log = []; }
  /* ---- where */
  at(b, d) { const a = d / this.R, t = b * D2R; return V3(Math.sin(a) * Math.sin(t), Math.cos(a), -Math.sin(a) * Math.cos(t)); }
  // from a spot: bearing 0 = on, away from the start; 90 = to the right
  off(u, b, d) { const N = V3(0, 1, 0), t = u.clone().multiplyScalar(u.y).sub(N); if (t.lengthSq() < 1e-8) t.set(0, 0, -1); t.addScaledVector(u, -t.dot(u)).normalize(); const s = V3().crossVectors(t, u), a = b * D2R, dir = t.multiplyScalar(Math.cos(a)).addScaledVector(s, Math.sin(a)), q = d / this.R;
    return u.clone().multiplyScalar(Math.cos(q)).addScaledVector(dir, Math.sin(q)).normalize(); }
  place(id, u, r) { this.places[id] = {u, r}; return u; }
  P(id) { return this.places[id].u; }
  m(a, b) { return a.angleTo(b) * this.R; }
  r(a, b) { return a + this.rnd() * (b - a); }
  pick(L) { return L[(this.rnd() * L.length) | 0]; }
  z() { return 1 + (this.rnd() * 2e9 | 0); }
  // spots every `gap` m along a line of places, bending a little (wig m) the way a real path does
  way(pts, gap, wig) { const out = []; let ph = this.r(0, 6), s = 0; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], L = this.m(a, b), n = Math.max(1, Math.round(L / gap)), side = V3().crossVectors(a, b).normalize();
      for (let j = i === 1 ? 0 : 1; j <= n; j++) { const q = j / n, u = a.clone().lerp(b, q); if (wig && side.lengthSq() > .5) u.addScaledVector(side, Math.sin(q * Math.PI) * Math.sin(ph + (s + q * L) * .11) * wig / this.R); out.push(u.normalize()); } s += L; } return out; }
  /* ---- marks */
  dab(a, u, o) { const d = Object.assign({a, u: f5(u), z: this.z()}, o); this.L.push(d); const D = WorldPaint.def(a); if (!D) throw new Error('no such asset ' + a); if (['land', 'region', 'cave', 'fill'].includes(D.kind)) this._w = null; return d; }
  stroke(a, us, o) { const k = ++this.k; us.forEach((u, i) => this.dab(a, u, Object.assign({k}, typeof o === 'function' ? o(i, us.length) : o))); return this; }
  // land: raise / dig a shape. soft sides unless told otherwise
  raise(u, r, h, o) { return this.dab('land:sculpt', u, Object.assign({r, h, y: 0, k: ++this.k, f: 'natural', p: 'soft', o: 1}, o)); }
  hill(u, r, h) { this.dab('land:hill', u, {r, h, k: ++this.k}); return this; }
  massif(u, r, h) { this.dab('land:massif', u, {r, h, k: ++this.k}); return this; }
  range(us, r, h) { return this.stroke('land:range', us, {r, h}); }
  ridge(us, r, h) { return this.stroke('land:ridge', us, {r, h}); }
  gorge(us, r, h) { return this.stroke('land:gorge', us, typeof h === 'function' ? (i, n) => ({r, h: h(i / (n - 1))}) : {r, h}); }
  flat(u, r, h) { this.dab('land:plateau', u, {r, h, k: ++this.k}); return this; }
  // a road bed that climbs or falls evenly along the way, from h0 to h1
  ramp(us, r, h0, h1) { return this.stroke('land:plateau', us, (i, n) => ({r, h: +(h0 + (h1 - h0) * i / (n - 1)).toFixed(2)})); }
  pool(us, r, depth, o) { return this.stroke('water:pool', [].concat(us), Object.assign({r, h: -Math.abs(depth), y: 0, w: 92, f: 'natural', p: 'soft', o: 1}, o)); }
  lava(us, r, depth, o) { return this.stroke('water:lava', [].concat(us), Object.assign({r, h: -Math.abs(depth), y: 0, w: 85, f: 'natural', p: 'soft', o: 1}, o)); }
  region(kind, u, r, o) { this.dab('region:' + kind, u, Object.assign({r}, o)); this.keep.push([u, r * 1.08]); return this; }
  // ground textures: a way, or a patch
  path(tex, us, r, s) { const gap = Math.max(.8, r * .6), k = ++this.k; let last = null; for (const u of us) { if (last && this.m(last, u) < gap * .7) continue; last = u; this.dab('path:' + tex, u, {r, s: s || 100, k}); this.keep.push([u, r + .4]); } return this; }
  patch(tex, u, r, s) { const k = ++this.k; this.dab('path:' + tex, u, {r, s: s || 140, k}); return this; }
  fence(kind, us, s) { const k = ++this.k; us.forEach((u, i) => { const v = us[Math.min(us.length - 1, i + 1)], w = us[Math.max(0, i - 1)]; this.dab('fence:' + kind, u, {s: s || 100, y: 0, k}); }); return this; }
  ring(u, r, a0, a1, gap) { const n = Math.max(2, Math.round(r * Math.abs(a1 - a0) * D2R / gap)); return Array.from({length: n + 1}, (_, i) => this.off(u, a0 + (a1 - a0) * i / n, r)); }
  /* ---- the ground as painted so far */
  w() { if (this._w) return this._w; if (this._old) this._old.dispose(); const c = World3D.merge(this.cfg); for (const s of ['scenery', 'cover', 'pillars', 'kits', 'atmosphere', 'sky', 'placement']) if (c[s]) c[s].enabled = false;
    c.paint = {p1: this.L.filter(d => { const D = WorldPaint.def(d.a); if (!D) throw new Error('no such asset ' + d.a); return ['land', 'region', 'cave', 'fill'].includes(D.kind) || d.a === 'deck'; })};
    this._w = this._old = new World3D.World(this.scene || (this.scene = new THREE.Scene()), c, {seed: this.cfg.planet.seed, planet: 1, radius: this.R, theme: 'x', studio: true}); return this._w; }
  h(u) { return this.w().hU(u); }
  slope(u, r) { const w = this.w(), a = [0, 1, 2, 3, 4, 5].map(i => w.hU(this.off(u, i * 60, r))); return Math.max(...a) - Math.min(...a); }
  /* ---- caves: a tunnel along us from the ground at its first spot (or from h0) down / up to `to` m, then level. c = headroom */
  tunnel(us, r, to, o) { o = o || {}; const w = this.w(), k = ++this.k, sl = o.slope || 24, S = this.way(us, r * .7, o.wig); let h = o.h0 != null ? o.h0 : Cave3D.startAt(w, S[0]); const L = S.map((u, i) => { if (i) h = Cave3D.next(h, to, this.m(S[i - 1], u), sl); return {a: o.hole ? 'cave:hole' : 'cave:tunnel', u: f5(u), r, h: +h.toFixed(2), z: this.z(), k, c: o.c || 5, g: o.g == null ? 1 : o.g}; });
    if (o.up) Cave3D.surfaceEnd(w, L, sl); this.L.push(...L); this._w = null; const e = L[L.length - 1]; if (Math.abs(e.h - to) > .6 && !o.up) this.log.push(this.name + ': tunnel ends at ' + e.h + ' m, wanted ' + to); return e.h; }
  cavern(u, r, h, c, o) { return this.stroke('cave:cavern', [u], Object.assign({r, h, c, g: 1}, o)); }
  shaft(u, r, h) { return this.stroke('cave:shaft', [u], {r, h, c: 2.2, g: 0}); }
  // running water: a spring pool at u whose bank is open into the channel (a gorge) below it
  spring(us, r, depth) { us = [].concat(us); const w = this.w(), k = ++this.k, L = us.map(u => ({a: 'water:run', u: f5(u), r, h: -depth, y: 0, z: this.z(), k, w: 95, f: 'round', p: 'flat', o: 1, q: 'spring'})), top = Flow3D.rimLevel(w, L);
    L.forEach(d => { d.l = +(top - .3).toFixed(2); d.b = +(top - depth).toFixed(2); }); this.L.push(...L); this._w = null; return top - .3; }
  pour(u, m3, lava) { this.dab(lava ? 'water:lavafill' : 'water:fill', u, {h: +(Cave3D.startAt(this.w(), u) + 1).toFixed(2), v: m3}); return this; }
  /* ---- things */
  put(a, u, s, y, r) { this.dab(a, u, {s: s || 100, y: +(y == null ? this.r(0, 6.28) : y).toFixed(3)}); this.solid.push([u, r == null ? 1.2 : r]); return this; }
  // facing: the yaw that turns a thing at u toward v
  face(u, v) { const g = new THREE.Group(); g.quaternion.setFromUnitVectors(V3(0, 1, 0), u); const d = v.clone().addScaledVector(u, -v.dot(u)).applyQuaternion(g.quaternion.invert()); return Math.atan2(d.x, d.z); }
  free(u, r, o) { const w = this.w(); o = o || {}; if (!o.on && this.keep.some(k => this.m(k[0], u) < k[1] + r * .6)) return false; if (this.solid.some(k => this.m(k[0], u) < k[1] + r)) return false; const h = w.hU(u); if (h < (o.lo == null ? -1e9 : o.lo) || h > (o.hi == null ? 1e9 : o.hi)) return false;
    if (w.cvN) { const I = w.caveU(u); if (I && I.hit && !I.roofed) return false; } const wet = w.wetU(u); if (o.wet ? !wet : wet && !o.any) return false; if (o.wet || o.any) { const b = w.waterU(u, h); if (b && b.b.painted) return false; } return this.slope(u, Math.max(.8, r)) < (o.steep || 1.6) * Math.max(.8, r); }
  // n things of the list `as` round u within r m; o: gap (m kept clear round each), s [from, to] size %, lo / hi height, steep, in (inner clear ring), wet
  strew(as, u, r, n, o) { o = o || {}; as = [].concat(as); const s = o.s || [80, 125], g = o.gap || 1.5; let done = 0; for (let t = 0; t < n * 14 && done < n; t++) { const d = Math.sqrt(this.r((o.in || 0) ** 2 / (r * r), 1)) * r, v = this.off(u, this.r(0, 360), d); if (!this.free(v, g, o)) continue;
      this.put(this.pick(as), v, Math.round(this.r(s[0], s[1])), null, g); done++; } if (done < n) { this.left += n - done; if (n - done > 4) this.log.push(as[0] + ' ' + done + '/' + n); } return this; }
  cover(as, u, r, n, o) { o = o || {}; as = [].concat(as); const m = Math.max(1, Math.round(n / 14)); for (let i = 0; i < m; i++) { const v = this.off(u, this.r(0, 360), Math.sqrt(this.rnd()) * r); if (this.keep.some(k => this.m(k[0], v) < k[1])) continue; this.dab(this.pick(as), v, {r: Math.min(5, r), n: 14, s: Math.round(this.r(85, 130))}); } return this; }
  // small woods of one kind of tree each + a few stones, and low hills, over the open ground between lo and hi m from the start (not in keep places)
  copses(kinds, n, lo, hi, o) { o = o || {}; for (let i = 0, t = 0; i < n && t < n * 9; t++) { const v = this.at(this.r(0, 360), Math.sqrt(this.r(0, 1) * .75 + .25 * this.rnd()) * (hi - lo) + lo); if (Object.values(this.places).some(q => this.m(q.u, v) < q.r + 12) || !this.free(v, 6, {steep: .5})) continue; const as = this.pick(kinds); this.strew(as, v, this.r(8, 13), Math.round(this.r(5, 10)), {gap: o.gap || 2.4, s: o.s || [95, 160]}); if (o.with) this.strew(o.with, v, 13, 2, {gap: 1.5}); i++; } return this; }
  swells(n, lo, hi, h) { for (let i = 0, t = 0; i < n && t < n * 9; t++) { const v = this.at(this.r(0, 360), this.r(lo, hi)); if (Object.values(this.places).some(q => this.m(q.u, v) < q.r + 16)) continue; this.hill(v, this.r(12, 22), this.r(h[0], h[1])); i++; } return this; }
  // the sign of the disaster: dark stone and crystal burst out of the ground, denser the nearer you get to the end of the journey
  shard(u, n, r, s) { this.patch('cracked_mud', u, r * .8, 120); for (let i = 0; i < n; i++) { const v = this.off(u, i * 137.5 + this.r(-20, 20), r * Math.sqrt((i + .3) / n)); if (!this.solid.some(k => this.m(k[0], v) < k[1])) this.put('crystal', v, Math.round((s || 100) * this.r(.6, 1.4)), null, .9); } return this; }
  /* ---- who lives here: id, place (id or [u, r]), area (spot / cave / seabed / water ...), groups, o = {hours, add (levels), after} */
  live(id, where, groups, o) { o = o || {}; if (!CREATURES[id]) throw new Error('no such creature ' + id); const p = typeof where === 'string' ? this.places[where] : {u: where[0], r: where[1]}; if (!p) throw new Error('no such place ' + where);
    const s = {area: o.area || 'spot', u: f5(p.u), r_m: Math.round(Math.max(4, Math.min(80, o.r || p.r))), groups}; if (s.area !== 'spot') s.near = true; if (o.hours) s.hours = o.hours; if (o.add) s.levels_add = o.add; if (o.after) s.after_min = o.after; (this.cast[id] = this.cast[id] || []).push(s); return this; }
  // anywhere on the planet in ground of one kind
  roam(id, area, groups, o) { o = o || {}; const s = {area, groups}; if (o.hours) s.hours = o.hours; if (o.add) s.levels_add = o.add; (this.cast[id] = this.cast[id] || []).push(s); return this; }
  done() { if (this._old) this._old.dispose(); const c = JSON.parse(JSON.stringify(this.cfg)); return {file: {format: 'pb_planet', version: 1, name: this.name, saved: PLAN_DATE, cfg: c}, cast: this.cast, left: this.left, log: this.log, dabs: this.L.length, places: Object.fromEntries(Object.entries(this.places).map(([k, p]) => [k, {u: f5(p.u), r: p.r}]))}; }
}
return {Plan, V3, D2R, f5};
})();

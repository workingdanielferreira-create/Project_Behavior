'use strict';
/* Flow 3D (Mr D 2026-12-26): "a 'running water' painter which will paint water as normal but if this water's space gets
   an opening, it should simulate a flow of water into the channel that's available to it."

   The Asset painter's Running water brush (`water:run`), shared by World Studio 3D and the game. Load it after
   js/world3d.js and js/cave3d.js (it patches World3D.World, adds the settings section "Running water" and its brush).

   Painted, it is an ordinary painted pool (js/worldpaint.js `water:pool`: same basin, ripples, splashes, hidden hold).
   Its surface height is worked out when it is painted (rimLevel) and stored in the dabs (`l`), so digging its bank away
   afterwards does not just lower it: the water runs out through the gap.

   The run itself is a real little shallow-water simulation, not a drawn-on river. A grid of cells (cell_m) is laid from
   the pool outward, only where water gets to. Every cell has a ground height and a depth; between neighbours runs a
   "virtual pipe" whose flow speeds up with the difference of their water surfaces and is limited by what the giving cell
   holds (Mei et al. 2007, "Fast hydraulic erosion simulation and visualization on GPU": the pipe model). So it follows
   whatever is there: down a dug channel, over a cliff, round a rock ledge, into a tunnel's mouth (js/cave3d.js: a roofed
   spot has two cells, the rock on top and the floor under it), filling a hollow until it brims over. Thin films soak into the ground
   (soak_pct), so a flood on open ground ends; lakes and the sea take in whatever reaches them.
     Source "spring" (`q` = 'spring'): the pool wells up while it runs (spring_mm), so after the first rush a steady river runs for as long as it is open.
     Source "pool"   (`q` = 'dry')   : only the painted water runs out; the pool drops until it is level with the channel.
   Fights: a crater or trench cut through the bank opens it too (fights_open); it closes as the hole fills back in.
   A rebuild (painting on, a live settings change) keeps the water where it was: MEM. */
const Flow3D = (function () {
const W3 = typeof World3D !== 'undefined' ? World3D : null, P = W3 && W3.World.prototype, WP = () => typeof WorldPaint !== 'undefined' ? WorldPaint : null;
const DT = 1 / 30, G = 9.8, FILM = .02, MAX = 9000, VMAX = 9;
const V3 = () => new THREE.Vector3();
const ASSET = {id: 'water:run', label: 'Running water', group: 'Land', kind: 'land', r: 6, h: 2.5, sculpt: true, lake: true, water: true, run: true,
  note: 'Paints water like Water (with depth). Then dig its bank open (Land depth, Gorge, Valley, a cave or tunnel): the water runs out through the gap and follows the way down, fills hollows, falls over cliffs. One stroke = one level pool. Paint it on a mountain and dig a channel down for a river.'};
if (typeof window !== 'undefined') (window.PAINT_EXTRA = window.PAINT_EXTRA || []).push(ASSET);
if (W3 && !W3.SECTIONS.some(s => s.id === 'flow')) W3.SECTIONS.push({id: 'flow', title: 'Running water', help: 'Water painted with the Asset painter\'s Running water brush: when its bank is open it runs down whatever channel it finds. Each pool\'s source (keeps flowing / runs dry) is picked on the brush.', fields: [
  ['enabled', 'Running water flows', 'bool', true, 0, 0, 0, 'Off = the pools stay, nothing runs out.'],
  ['speed_pct', 'Flow speed (%)', 'num', 100, 20, 300, 5, 'How fast the water runs.'],
  ['spring_mm', 'Spring strength (mm a second)', 'num', 60, 5, 500, 5, 'How fast a "Keeps flowing" pool wells up while it runs: 60 = 6 m³ a second for every 100 m² of pool. High = a flood, low = a brook.'],
  ['soak_pct', 'Soaks into the ground (%)', 'num', 100, 0, 500, 10, 'Thin water spreading over open ground sinks in. 0 = it floods on; higher = it dries up sooner. Water in a channel hardly soaks.'],
  ['foam_pct', 'Foam (%)', 'num', 100, 0, 300, 5, 'White streaks on fast water and falls.'],
  ['fights_open', 'Fights can open a bank', 'bool', true, 0, 0, 0, 'A crater or trench cut through the bank lets the water out until the hole fills back in.'],
  ['running_start', 'Rivers already running at the start', 'bool', true, 0, 0, 0, 'Springs have found their way before the fight starts. Off = they start to flow when the world appears.']]});

const MEM = new Map();   // seed | planet | radius -> the last streams there

/* ---------------------------------------------------------------- the painted pools */
/* Its bed (`b` = the floor's height, stored with the level): the ground is dug down to one level floor in the brush's shape, on
   a mountain top or a slope too, after the layers. rp / rs = [xyz, radius, bed, shape] in planet space / the scene frame. */
if (P) { const _bt = P._buildTerrain; P._buildTerrain = function () { this.rn = 0; _bt.call(this); const by = new Map(); if (!WP() || !this.tValleys) return;
    WP().dabsOf(this.cfg, this.planetNo).forEach(d => { if (d.a !== 'water:run') return; if (!by.has(d.k)) by.set(d.k, []); by.get(d.k).push(d); });
    const bed = []; for (const L of by.values()) for (const d of L) if (d.b != null) { const c = V3().fromArray(d.u).normalize(); bed.push(c.x, c.y, c.z, d.r, d.b, 10 + Math.max(0, W3.SHAPES.indexOf(d.f || 'round')) * 3 + Math.max(0, W3.PROFILES.indexOf(d.p || 'flat')) + Math.min(.998, (((d.y || 0) / (Math.PI * 2)) % 1 + 1) % 1)); }
    if (bed.length) { this.rp = new Float64Array(bed); this.rs = new Float64Array(bed); this.rn = bed.length / 6; }
    // the painted lake each stroke made (worldpaint.js terrain(): one per stroke while nothing else was painted between)
    const own = []; for (const L of by.values()) { const c = V3().fromArray(L[0].u).normalize(), v = this.tValleys.find(t => t.painted && !t.run && t[0].c.distanceTo(c) < 1e-4); if (!v) continue;
      v.run = {spring: L[0].q !== 'dry', k: L[0].k}; v.dabs = L.map(d => ({c: V3().fromArray(d.u).normalize(), r: d.r})); if (L[0].l != null) v.level = L[0].l; own.push(v); }
    // strokes that touch are one body of water, at the lower of their levels
    for (let i = 0; i < own.length; i++) for (let j = i + 1; j < own.length; j++) { const a = own[i], b = own[j]; if (!a.dabs.some(p => b.dabs.some(q => p.c.distanceTo(q.c) * this.R < (p.r + q.r) * .95))) continue;
      a.push(...b); a.dabs.push(...b.dabs); a.run.spring = a.run.spring || b.run.spring; if (b.level != null) a.level = a.level == null ? b.level : Math.min(a.level, b.level); this.tValleys.splice(this.tValleys.indexOf(b), 1); own.splice(j, 1); j = i; } };
  P._runBed = function (nx, ny, nz, h, planet) { const T = planet ? this.rp : this.rs, R = this.R; let F = NaN, h0 = h, e = 0;
    for (let j = 0, n = this.rn * 6; j < n; j += 6) { const r = T[j + 3] / R; if (T[j + 4] !== F) { h0 = h; F = T[j + 4]; e = 0; } if ((nx - T[j]) ** 2 + (ny - T[j + 1]) ** 2 + (nz - T[j + 2]) ** 2 >= r * r || h0 <= F) continue;
      e = Math.max(e, W3.shapedE(nx, ny, nz, T[j], T[j + 1], T[j + 2], T[j + 3], T[j + 5], R)); h = h0 + (F - h0) * e; }
    return h; };
  const _ts = P._tScene; P._tScene = function () { _ts.call(this); if (!this.rn) return; const v = V3(); for (let j = 0; j < this.rp.length; j += 6) { v.set(this.rp[j], this.rp[j + 1], this.rp[j + 2]).applyQuaternion(this.Q); this.rs[j] = v.x; this.rs[j + 1] = v.y; this.rs[j + 2] = v.z; } }; }
/* the surface height a full pool painted here gets: the lowest bank round it on the ground as it is now. A channel already dug
   to this spot does not count (that is what it will run out of): a gap narrower than ~2 x win with a wall on both sides, that
   goes on outward. A pool or lake beside it counts with its water. */
function rimLevel(w, L) { const R = w.R, D = L.map(d => ({c: V3().fromArray(d.u).normalize(), r: d.r})), win = Math.max(2, Math.min(6, D[0].r * .75)); let lo = Infinity, any = null;
  const ring = off => { const pts = []; D.forEach((d, i) => w._ring(d.c, d.r + off, Math.max(24, Math.min(160, Math.round(d.r * 12)))).forEach(u => { if (D.some((q, j) => j !== i && q.c.distanceTo(u) * R < q.r + off - .01)) return;
    const g = w.hU(u), a = w.waterOn ? w.waterU(u, g) : null, full = a && a.b.kind !== 'stream' ? w.levelOf(a.b, true) : g; pts.push({u, h: full > g ? full + .15 : g, wet: full > g}); })); return pts; };
  const gap = (pts, p, u) => { let ax = null, a = 9e9, b = 9e9; const W = []; for (const q of pts) { const d = q.u.distanceTo(u) * R; if (d < win * 2 && q.h - p.h >= .5 + .35 * d) { W.push({d, t: q.u.clone().sub(u)}); if (d < a) { a = d; ax = W[W.length - 1].t; } } }   // the nearest wall, and the nearest one across from it
    for (const q of W) if (q.d < b && q.t.dot(ax) < 0) b = q.d; return a + b < win * 2; };
  const far = ring(3.4); for (const off of [.35, .9, 1.5]) { const pts = ring(off); for (const p of pts) { any = p; if (p.h >= lo) continue; if (!p.wet && gap(pts, p, p.u)) { let o = null, b = 9; for (const q of far) { const d = q.u.distanceTo(p.u); if (d < b) { b = d; o = q; } } if (!o || gap(far, o, o.u) || o.h > p.h + 1) continue; } lo = p.h; } }
  return (lo < Infinity ? lo : any ? any.h : w.hU(D[0].c)) - .15; }

/* ---------------------------------------------------------------- one stream = the pools that lie together + their water */
class Stream {
  constructor(w, bodies) { this.w = w; this.src = bodies; const R = this.R = w.R, C = w.cfg.flow; this.s = Math.max(.6, Math.min(1.1, R / 60)); this.C = C;
    this.c = bodies[0].c.clone(); this.t1 = new THREE.Vector3(Math.abs(this.c.y) < .9 ? 0 : 1, Math.abs(this.c.y) < .9 ? 1 : 0, 0).cross(this.c).normalize(); this.t2 = V3().crossVectors(this.c, this.t1);
    this.n = 0; this.locs = new Map(); this.list = [];
    this.g0 = new Float32Array(MAX); this.g = new Float32Array(MAX); this.d = new Float32Array(MAX); this.H = new Float32Array(MAX); this.sink = new Float32Array(MAX); this.lake = new Int16Array(MAX).fill(-1);
    this.u = new Float32Array(MAX * 3); this.gp = new Float32Array(MAX * 2); this.vel = new Float32Array(MAX * 2); this.rock = new Uint8Array(MAX); this.open = new Uint8Array(MAX);
    this.out = new Float32Array(MAX); this.fx = new Float32Array(MAX); this.fy = new Float32Array(MAX); this.vis = new Float32Array(MAX); this.vn = new Uint8Array(MAX);
    this.ea = []; this.eb = []; this.ex = []; this.eq = []; this.en = 0; this.quiet = 0; this.acc = 0; this.rate = 0; this.markN = -1; this.old = null; this.full = false; }
  key(i, j) { return (i + 4096) * 8192 + j + 4096; }
  unit(i, j) { const x = i * this.s, y = j * this.s, l = Math.hypot(x, y); if (l < 1e-6) return this.c.clone(); const th = l / this.R, k = Math.sin(th) / l; return this.c.clone().multiplyScalar(Math.cos(th)).addScaledVector(this.t1, x * k).addScaledVector(this.t2, y * k); }
  // unit vector -> grid spot [i, j] (not rounded)
  grid(u) { const x = u.dot(this.t1), y = u.dot(this.t2), h = Math.hypot(x, y), th = Math.atan2(h, u.dot(this.c)); if (h < 1e-7) return [0, 0]; const k = th * this.R / h / this.s; return [x * k, y * k]; }
  // the cell at u whose ground is nearest height h, or -1
  find(u, h) { const [x, y] = this.grid(u), o = this.locs.get(this.key(Math.round(x), Math.round(y))); if (!o) return -1; if (o.b < 0 || this.rock[o.b]) return o.a; return Math.abs(this.g0[o.b] - h) < Math.abs(this.g0[o.a] - h) ? o.b : o.a; }
  node(o, u, h, rock) { const k = this.n++; this.g0[k] = this.g[k] = h; this.d[k] = 0; this.sink[k] = -1e9; this.rock[k] = rock ? 1 : 0; this.u.set([u.x, u.y, u.z], k * 3); this.gp[k * 2] = o.i * this.s; this.gp[k * 2 + 1] = o.j * this.s; return k; }
  loc(i, j) { const K = this.key(i, j); let o = this.locs.get(K); if (o) return o; if (this.n > MAX - 3 || Math.hypot(i, j) * this.s > this.R * 1.5) { this.full = true; return null; }
    const w = this.w, u = this.unit(i, j), I = w.caveU ? w.caveU(u) : null; o = {i, j, a: -1, b: -1, cut: !!(I && !I.deck && I.top - I.floor > .3), roof: !!(I && I.roofed), deck: !!(I && I.deck), ex: false};   // deck: a cover (js/cover3d.js), open at its sides
    const top = I ? I.top : w.hU(u), fl = I ? I.floor : top; o.a = this.node(o, u, o.roof ? top : fl); if (o.roof) o.b = this.node(o, u, fl);
    this.locs.set(K, o); this.list.push(o);
    const lk = o.deck && o.b >= 0 ? o.b : o.a;   // a lake lies under a cover, not on it
    for (const k of [o.a, o.b]) { if (k < 0) continue; const h = this.g0[k];
      this.src.forEach((b, q) => { if (k === lk && this.lake[k] < 0 && h < b.full - .02 && w._inB(b, u)) this.lake[k] = q; });
      if (this.lake[k] < 0 && k === lk) for (const b of w.waters) if (!b.run && h < b.full && w._inB(b, u)) this.sink[k] = Math.max(this.sink[k], w.levelOf(b));
      if (this.old && this.lake[k] < 0) { const m = this.old.find(u, h); if (m >= 0 && this.old.lake[m] < 0 && Math.abs(this.old.g0[m] - h) < .3) this.d[k] = this.old.d[m]; } }
    // pipes to the neighbours that are already there
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const p = this.locs.get(this.key(i + di, j + dj)); if (!p) continue;
      this.pipe(o.a, p.a, di, dj, true);
      if (o.b >= 0 && p.b >= 0 && !this.rock[p.b]) this.pipe(o.b, p.b, di, dj, true);
      else if (o.b >= 0) { if ((p.cut || o.deck) && !p.roof) this.pipe(o.b, p.a, di, dj, true); else if (!p.roof) this.stone(p, o.b, di, dj); }
      else if (p.b >= 0 && !this.rock[p.b]) { if (o.cut || p.deck) this.pipe(o.a, p.b, di, dj, true); else this.stone(o, p.b, -di, -dj); } }
    this.dirty = true; return o; }
  // solid rock beside a tunnel floor: a cell that is only there so the water's edge is drawn into the wall
  stone(o, from, di, dj) { if (o.b < 0) { if (this.n > MAX - 2) return; o.b = this.node(o, V3().fromArray(this.u, o.a * 3), this.g0[o.a], true); } this.pipe(from, o.b, di, dj, false); }
  pipe(a, b, di, dj, flows) { this.ea.push(a); this.eb.push(b); this.ex.push(flows ? (di ? di : dj * 2) : 0); this.eq.push(0); this.en++; }
  expand(o) { if (o.ex) return; o.ex = true; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) if (a || b) this.loc(o.i + a, o.j + b); }
  start() { const s = this.s; for (const b of this.src) for (const q of b.dabs) { const [x, y] = this.grid(q.c), r = Math.ceil(q.r / s) + 1; for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) if (Math.hypot(i, j) * s <= q.r + s) this.loc(Math.round(x) + i, Math.round(y) + j); }
    this.grow(); this.holes(); }
  grow() { for (let q = 0; q < this.list.length && !this.full; q++) { const o = this.list[q]; if (!o.ex && (this.d[o.a] > FILM || o.b >= 0 && this.d[o.b] > FILM || this.lake[o.a] >= 0 || o.b >= 0 && this.lake[o.b] >= 0)) this.expand(o); } }
  // craters and trenches (world3d.js marks): the ground of the cells they reach
  holes() { const w = this.w; if (!this.C.fights_open) return; const M = w.marks.filter(m => m.hole); if (!M.length && !this.dug) return; const u = V3(), t = V3(), R = this.R; this.dug = M.length > 0;
    for (let k = 0; k < this.n; k++) { let dig = 0; u.fromArray(this.u, k * 3); for (const mk of M) { const H = mk.hole; t.copy(u).sub(H.u); if (t.lengthSq() * R * R > (H.hl + H.w + 1) ** 2) continue; t.addScaledVector(H.u, -t.dot(H.u)).multiplyScalar(R);
        const al = H.dir ? t.dot(H.dir) : 0, ac = Math.sqrt(Math.max(0, t.lengthSq() - al * al)), q = Math.hypot(Math.max(0, Math.abs(al) - H.hl), Math.max(0, ac - this.s * .35)) / H.w; if (q >= 1) continue;
        const left = mk.fade > 0 ? mk.fade - (w.time - mk.born) : 9; dig = Math.max(dig, H.depth * (H.crater ? 1 - Math.pow(q, 2.6) : 1 - q * q) * Math.max(0, Math.min(1, left / 2))); }
      if (this.g[k] !== this.g0[k] - dig) { this.g[k] = this.g0[k] - dig; this.quiet = 0; } } }
  level(k) { const q = this.lake[k]; if (q >= 0) { const L = this.lv[q]; return L > this.g[k] ? L : this.g[k]; } return this.sink[k] > this.g[k] ? this.sink[k] : this.g[k] + this.d[k]; }
  step(dt) { const w = this.w, {g, d, H, ea, eb, eq, ex, out, fx, fy, lake, sink, vel} = this, n = this.n, m = this.en, s = this.s, A = s * s, sp = this.C.speed_pct / 100, damp = Math.pow(.62, dt * 2), vmax = VMAX * Math.max(.4, sp);
    this.lv = this.src.map(b => w.levelOf(b)); for (let k = 0; k < n; k++) { H[k] = this.level(k); out[k] = fx[k] = fy[k] = 0; }
    for (let e = 0; e < m; e++) { if (!ex[e]) continue; const a = ea[e], b = eb[e]; let q = eq[e]; if (lake[a] >= 0 && lake[b] >= 0) { eq[e] = 0; continue; }
      const up = H[a] > H[b] ? a : b, bed = Math.max(g[a], g[b]), dp = Math.min(3, H[up] - bed - (lake[up] >= 0 ? .01 : FILM)); if (dp <= 0) { eq[e] = 0; continue; }
      q = q * damp + dt * G * sp * sp * dp * (H[a] - H[b]);   // m³/s through a face s wide (s / s cancels)
      const lim = dp * s * vmax; if (q > lim) q = lim; else if (q < -lim) q = -lim;
      const from = q > 0 ? a : b; if (sink[from] > g[from]) q = 0;   // lakes and the sea only take in
      eq[e] = q; if (q > 0) out[a] += q; else out[b] -= q; }
    for (let k = 0; k < n; k++) out[k] = lake[k] >= 0 || out[k] * dt <= d[k] * A ? 1 : d[k] * A / (out[k] * dt);
    let big = 0, run = 0; const took = this.src.map(() => 0);
    for (let e = 0; e < m; e++) { let q = eq[e]; if (!q) continue; const a = ea[e], b = eb[e]; q = eq[e] = q * out[q > 0 ? a : b]; const v = q * dt / A;
      if (lake[a] >= 0) { took[lake[a]] += q * dt; run += Math.max(0, q); } else d[a] -= v; if (lake[b] >= 0) { took[lake[b]] -= q * dt; run += Math.max(0, -q); } else d[b] += v; big = Math.max(big, Math.abs(q));
      const o = ex[e]; if (o === 1 || o === -1) { fx[a] += q * o; fx[b] += q * o; } else { fy[a] += q * o / 2; fy[b] += q * o / 2; } }
    const soak = this.C.soak_pct / 100 * dt, ease = Math.min(1, dt * 5); let change = 0;
    for (let k = 0; k < n; k++) { if (lake[k] >= 0) d[k] = Math.max(0, H[k] - g[k]); else if (sink[k] > g[k]) d[k] = sink[k] - g[k]; else if (d[k] > 0) { d[k] = Math.max(0, d[k] - soak * (d[k] < .12 ? .016 : .0012)); change = Math.max(change, Math.abs(g[k] + d[k] - H[k])); } else d[k] = 0;
      const f = d[k] > .015 ? .5 / (Math.max(.08, d[k]) * s) : 0; let vx = fx[k] * f, vy = fy[k] * f; const l = Math.hypot(vx, vy); if (l > vmax) { vx *= vmax / l; vy *= vmax / l; } vel[k * 2] += (vx - vel[k * 2]) * ease; vel[k * 2 + 1] += (vy - vel[k * 2 + 1]) * ease; }
    const spr = this.C.spring_mm / 1000 * dt, area = this.src.map(() => 0); for (let k = 0; k < n; k++) if (lake[k] >= 0) area[lake[k]] += A;
    this.src.forEach((b, q) => { if (b.run.spring) b.amount = Math.max(0, Math.min(1, b.amount + (spr * area[q] - took[q]) / Math.max(1, b.vol))); else if (took[q]) b.amount = Math.max(0, Math.min(1, b.amount - took[q] / Math.max(1, b.vol))); });
    this.rate += (run - this.rate) * Math.min(1, dt * 2); this.quiet = change < .0015 && big < .02 ? this.quiet + dt : 0; }
  // settled before anyone looks: big steps until nothing changes or the time is up
  prewarm(ms) { const t0 = performance.now(); for (let i = 0; i < 5400; i++) { this.step(DT); if (i % 6 === 0) this.grow(); if (this.quiet > 3 || i % 30 === 29 && performance.now() - t0 > ms) break; } }

  /* ---------------- drawing: one vertex per cell, the squares between wet ones */
  build() { const w = this.w, pal = w.pal, Wt = w.cfg.water, g = this.geo = new THREE.BufferGeometry(), dyn = (a, n) => { const t = new THREE.BufferAttribute(a, n); t.setUsage(THREE.DynamicDrawUsage); return t; };
    this.pos = new Float32Array(MAX * 3); this.idx = new Uint16Array(MAX * 12); this.dep = new Float32Array(MAX);
    g.setAttribute('position', dyn(this.pos, 3)); g.setAttribute('normal', dyn(this.u, 3)); g.setAttribute('gp', dyn(this.gp, 2)); g.setAttribute('fv', dyn(this.vel, 2)); g.setAttribute('dep', dyn(this.dep, 1)); g.setIndex(dyn(this.idx, 1)); g.setDrawRange(0, 0); g.boundingSphere = new THREE.Sphere(V3(), this.R * 3); w.geos.push(g);
    this.ripA = []; this.ripB = []; for (let i = 0; i < 24; i++) { this.ripA.push(new THREE.Vector4(0, 1, 0, -1e6)); this.ripB.push(new THREE.Vector4(0, 0, 0, 1)); }
    const op = 1 - Math.max(0, Math.min(.95, Wt.clarity_pct / 100)), U = {wRip: {value: this.ripA}, wRipB: {value: this.ripB}, wT: w.wTime, wR: {value: this.R}, wFoam: {value: new THREE.Color(pal.foam || 0xffffff)}, wK: {value: this.C.foam_pct / 100}};
    const m = this.mat = w.nbMat(new THREE.MeshToonMaterial({color: this.src[0].color || pal.water || 0x2f8fd0, gradientMap: w.grad, transparent: true, opacity: op, side: THREE.DoubleSide}));
    m.customProgramCacheKey = () => 'pbFlow'; m.onBeforeCompile = sh => { Object.assign(sh.uniforms, U);
      sh.vertexShader = 'uniform vec4 wRip[24];\nuniform vec4 wRipB[24];\nuniform float wT;\nuniform float wR;\nattribute vec2 gp;\nattribute vec2 fv;\nattribute float dep;\nvarying vec2 vG;\nvarying vec2 vF;\nvarying float vD;\nvarying float vW;\nvarying float vSt;\n' + sh.vertexShader.replace('#include <begin_vertex>', VS);
      sh.fragmentShader = 'uniform vec3 wFoam;\nuniform float wT;\nuniform float wK;\nvarying vec2 vG;\nvarying vec2 vF;\nvarying float vD;\nvarying float vW;\n' + NOISE + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + FS); };
    w.mats['flow' + w.flows.length] = m; this.mesh = new THREE.Mesh(g, m); this.mesh.renderOrder = 3; this.mesh.frustumCulled = false; w.root.add(this.mesh);
    this.body = {kind: 'stream', stream: this, c: this.c, amount: 1, shown: 1, full: 0, floor: 0, sizeK: 1, ripA: this.ripA, ripB: this.ripB, qi: new THREE.Quaternion(), slot: 0, run: {}}; this.mesh.userData.water = this.body; this.draw(); }
  draw() { const {n, g, d, H, vis, vn, ea, eb, u, pos, dep, lake, R, rock} = this, wet = k => lake[k] >= 0 ? H[k] > g[k] + .01 : !rock[k] && d[k] > FILM * 1.2;   // (a drained part of the pool is dry bank)
    for (let k = 0; k < n; k++) { vn[k] = 0; if (wet(k)) { vis[k] = this.lv ? this.level(k) : g[k] + d[k]; vn[k] = 255; } else vis[k] = 0; }
    // the first dry cells: level with the water beside them where the bank is higher (its edge runs into the bank), else down to the ground
    for (let pass = 1; pass < 3; pass++) for (let e = 0; e < this.en; e++) for (const [a, b] of [[ea[e], eb[e]], [eb[e], ea[e]]]) { if (!vn[a] || vn[b] === 255 || (vn[a] !== 255 && vn[a] >= pass) || (vn[b] && this.vp[b] !== pass)) continue; if (!vn[b]) this.vp[b] = pass; vis[b] = (vis[b] * vn[b] + vis[a]) / (vn[b] + 1); vn[b]++; }
    for (let k = 0; k < n; k++) { let h = vis[k]; const W = vn[k] === 255; if (!vn[k]) h = g[k] - .1; else if (!W && g[k] < h) h = g[k] - .05; else if (W && lake[k] < 0) h = Math.max(h, g[k] + .07); dep[k] = W ? H[k] - g[k] : 0; const r = R + h; pos[k * 3] = u[k * 3] * r; pos[k * 3 + 1] = u[k * 3 + 1] * r; pos[k * 3 + 2] = u[k * 3 + 2] * r; }
    let c = 0; const I = this.idx, quad = (p, q, r, s) => { if (!(wet(p) || wet(q) || wet(r) || wet(s)) || (lake[p] >= 0 && lake[q] >= 0 && lake[r] >= 0 && lake[s] >= 0) || c > I.length - 6) return; if (!(d[p] > FILM && lake[p] < 0 || d[q] > FILM && lake[q] < 0 || d[r] > FILM && lake[r] < 0 || d[s] > FILM && lake[s] < 0)) return; I[c++] = p; I[c++] = q; I[c++] = r; I[c++] = p; I[c++] = r; I[c++] = s; };
    for (const o of this.list) { const p = this.locs.get(this.key(o.i + 1, o.j)), q = this.locs.get(this.key(o.i + 1, o.j + 1)), r = this.locs.get(this.key(o.i, o.j + 1)); if (!p || !q || !r) continue; const L4 = [o, p, q, r];
      if (!(L4.some(x => x.deck && x.roof && d[x.a] <= FILM)) && !(L4.some(x => x.cut && !x.roof) && L4.some(x => x.roof) && !L4.some(x => x.roof && d[x.a] > FILM))) quad(o.a, p.a, q.a, r.a);   // (the edge of a roof: the floor's own square below covers it)
      if (o.b >= 0 || p.b >= 0 || q.b >= 0 || r.b >= 0) { const f = x => x.b >= 0 ? x.b : x.a; if (L4.some(x => x.b >= 0 && !rock[x.b])) quad(f(o), f(p), f(q), f(r)); } }
    this.geo.setDrawRange(0, c); const T = this.geo.attributes, up = (a, k) => { a.updateRange.offset = 0; a.updateRange.count = n * k; a.needsUpdate = true; }; up(T.position, 3); up(T.normal, 3); up(T.gp, 2); up(T.fv, 2); up(T.dep, 1); this.geo.index.updateRange.count = Math.max(3, c); this.geo.index.needsUpdate = true; this.mesh.visible = c > 0; }
  // spray where it falls hard onto something lower
  spray(dt) { const w = this.w; if (this.C.foam_pct <= 0 || !w.dropMesh || w.drops.length > 260) return; for (let q = 0; q < 6; q++) { if (Math.random() > dt * 14) continue; const e = (Math.random() * this.en) | 0; if (!this.ex[e]) continue; const f = this.eq[e], a = f > 0 ? this.ea[e] : this.eb[e], b = f > 0 ? this.eb[e] : this.ea[e], fall = this.H[a] - this.H[b]; if (fall < .5 || Math.abs(f) < .15) continue;
      const u = V3().fromArray(this.u, b * 3), v = u.clone().multiplyScalar(1 + Math.random() * 2.2 * Math.min(2, fall)).addScaledVector(this.t1, (Math.random() - .5) * 2.4 + this.vel[b * 2] * .4).addScaledVector(this.t2, (Math.random() - .5) * 2.4 + this.vel[b * 2 + 1] * .4); w._drop(u.multiplyScalar(this.R + this.H[b] + .1), v, .04 + Math.random() * .07, 0); } }
  update(dt) { this.acc = Math.min(DT * 3, this.acc + dt); this.wait = (this.wait || 0) + dt; let k = 0;
    if (this.w.marks.length || this.dug) { this.ht = (this.ht || 0) + dt; if (this.ht > .15) { this.ht = 0; this.holes(); } }
    // asleep once nothing moves; a splash, a dig or a changed pool level wakes it
    const lv = this.src.reduce((a, b) => a + b.shown, 0); if (Math.abs(lv - (this.lv0 || 0)) > 1e-3) { this.quiet = 0; this.lv0 = lv; } if (this.quiet > 3 && this.wait < .5) { this.acc = 0; return; } this.wait = 0;
    while (this.acc >= DT) { this.acc -= DT; this.step(DT); k++; } if (!k) return; this.grow(); this.draw(); this.spray(k * DT); } }
Stream.prototype.vp = new Uint8Array(MAX);

const VS = `vec3 pn = normalize(position); float wd = 0.0;
for (int i = 0; i < 24; i++) { vec4 a = wRip[i]; vec4 b = wRipB[i]; float age = wT - a.w; if (b.z <= 0.0 || age < 0.0 || age > b.z) continue;
  float d = acos(clamp(dot(pn, a.xyz), -1.0, 1.0)) * wR; float x = d - age * b.y; wd += b.x * exp(-x * x / (b.w * b.w * 1.2)) * (1.0 - age / b.z) / (1.0 + d * 0.22) * cos(x * 6.2831853 / b.w); }
vG = gp; vF = fv; vD = dep; vW = wd;
vec3 transformed = position + pn * wd * step(0.02, dep);`;
const NOISE = `float pbH(vec2 p) { p = fract(p * vec2(0.1031, 0.1137)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }
float pbN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(pbH(i), pbH(i + vec2(1.0, 0.0)), f.x), mix(pbH(i + vec2(0.0, 1.0)), pbH(i + vec2(1.0, 1.0)), f.x), f.y); }
// noise smeared along the current = streaks lying the way the water runs
float pbS(vec2 p, vec2 v) { return (pbN(p - v) + pbN(p - v * 0.33) + pbN(p + v * 0.33) + pbN(p + v)) * 0.25; }
`;
// the pattern rides on the current in two overlapping passes (a flow map), so it never stretches or jumps
const FS = `{ float sp = length(vF); vec2 dir = sp > 0.02 ? vF / sp : vec2(0.0); float ph = fract(wT * 0.7), ph2 = fract(ph + 0.5), k = abs(ph - 0.5) * 2.0;
  vec2 sm = dir * 0.62 * min(1.0, sp); float n = mix(pbS((vG - vF * (ph - 0.5) * 1.43) * 1.9, sm * 1.9), pbS((vG + 7.3 - vF * (ph2 - 0.5) * 1.43) * 1.9, sm * 1.9), k);
  float fast = smoothstep(0.5, 4.5, sp), foam = smoothstep(0.0, 0.05, n - mix(0.80, 0.50, fast * wK)) * step(0.01, wK) * smoothstep(0.15, 0.6, sp);
  foam = max(foam, (1.0 - smoothstep(0.03, 0.10, vD + (n - 0.5) * 0.10)) * 0.75 * step(0.01, wK) * smoothstep(0.1, 0.5, sp)); foam = max(foam, smoothstep(0.06, 0.13, vW));
  diffuseColor.rgb *= 1.0 - 0.16 * smoothstep(0.52, 0.56, 1.0 - n) * smoothstep(0.1, 0.5, sp) - 0.25 * smoothstep(0.05, 0.14, -vW);
  diffuseColor.rgb = mix(diffuseColor.rgb, wFoam, foam); diffuseColor.a = mix(diffuseColor.a, 1.0, foam); }`;

/* ---------------------------------------------------------------- the world */
const memKey = w => w.seed + '|' + w.planetNo + '|' + w.R.toFixed(1);
const underRoof = (w, u, h) => { const I = w.cvN ? w.caveU(u) : null; return !!(I && I.roofed && !I.deck && h < I.top - 1); }, seaIn = w => !!(w.cfg.water.sea && w.cfg.water.flood_caves);
function build(w) { w.flows = []; const C = w.cfg.flow, K = memKey(w), had = MEM.get(K), L = w.waterOn && C && C.enabled ? w.waters.filter(b => b.run) : [];
  const groups = []; for (const b of L) { const g = groups.find(q => q[0].c.angleTo(b.c) < .7); if (g) g.push(b); else groups.push([b]); }
  for (const g of groups) { try { const s = new Stream(w, g); s.old = had && g.every(b => b.run.spring) && had.find(o => o.c.angleTo(s.c) < .7) || null;   // a pool that runs dry starts full again in every new world
      s.start(); if (!had && C.running_start && g.every(b => b.run.spring)) s.prewarm(w.sat ? 120 : 350); s.old = null; s.build(); w.flows.push(s); } catch (e) { console.error('PB3 running water', e); } }
  if (MEM.size > 12) MEM.delete(MEM.keys().next().value); MEM.set(K, w.flows.slice()); }
if (P) {
const _di = P.dispose; P.dispose = function () { _di.call(this); (this.flows || []).forEach(s => { s.w = s.mesh = s.geo = s.mat = s.body = null; s.src = []; }); };   // what MEM keeps of it: the cells' water only
const _ws = P._waterStep; P._waterStep = function (dt, g) { _ws.call(this, dt, g); if (this.flows) for (const s of this.flows) s.update(dt); };
const _wu = P.waterU; P.waterU = function (u, h) { if (h == null) h = this.hU(u); let best = null; const under = underRoof(this, u, h); if (!under || seaIn(this)) { best = _wu.call(this, u, h); if (under && best && best.b.kind !== 'sea') best = null; }   // a lake over a tunnel is not in it (the sea is, with Sea fills caves)
  if (this.flows) for (const s of this.flows) { const k = s.find(u, h); if (k < 0 || s.lake[k] >= 0 && best || s.d[k] < .05 || Math.abs(s.g0[k] - h) > 1.5) continue; const L = s.level(k); if (best && best.level >= L) continue; const b = Object.create(s.body); b.lv = L; b.cell = k; best = {b, level: L, depth: Math.max(0, L - h)}; }
  return best; };
// what lives there asks wetU: the same rule, so a cave under a lake is dry for creatures too
const _we = P.wetU; P.wetU = function (u) { if (!this.waterOn || !this.cvN) return _we.call(this, u); const h = this.hU(u); return underRoof(this, u, h) ? !!this.waterU(u, h) : _we.call(this, u); };
const _lo = P.levelOf; P.levelOf = function (b, full) { return b.kind === 'stream' ? (b.lv || 0) : _lo.call(this, b, full); };
// a splash into a stream throws out the water of the cells round it; the current brings it back
const _wh = P.waterHit; P.waterHit = function (b, u, dir, speed, o) { if (!b || b.kind !== 'stream') return _wh.call(this, b, u, dir, speed, o); const s = b.stream; if (b.lv == null) { const h = this.hFloorU ? this.hFloorU(u) : this.hU(u), k = s.find(u, h); b = Object.create(s.body); b.lv = k >= 0 ? s.level(k) : h; }
  b.amount = 1; const r = _wh.call(this, b, u, dir, speed, o); if (r === 'ripple') return r; const f = Math.min(.9, (speed / this.cfg.water.splash_speed - .8) * .4), R = this.R, rad = 1 + f * 2, q = V3(); for (let k = 0; k < s.n; k++) if (s.lake[k] < 0 && s.d[k] > 0 && q.fromArray(s.u, k * 3).distanceTo(u) * R < rad) s.d[k] *= 1 - f; s.quiet = 0; return 'splash'; };
const _wm = P.waterMeshes; P.waterMeshes = function () { return _wm.call(this).concat((this.flows || []).filter(s => s.mesh.visible).map(s => s.mesh)); };
// for the studio's readout: [{rate m³/s, cells, spring}]
P.flowInfo = function () { return (this.flows || []).map(s => ({rate: s.rate, area: Math.round(s.d.reduce((a, d, k) => a + (k < s.n && s.lake[k] < 0 && s.sink[k] < s.g[k] && d > FILM ? 1 : 0), 0) * s.s * s.s), spring: s.src.some(b => b.run.spring), full: s.full})); };
}
return {ASSET, rimLevel, build, Stream, MEM};
})();
if (typeof window !== 'undefined') window.Flow3D = Flow3D;

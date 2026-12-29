'use strict';
/* Black flames in 3D: Amaterasu (Mr D 2026-12-29: "basically black fire in an origami type of style", as in Naruto: the
   user looks at the target and the flames are simply THERE; "start out as a small flame at a specific place that quickly
   begins to burn outwards"). Shared by the V3 game and FX Studio 3D through fx3d.js, like cleave3d.js.
   An effect with fx3d.am_style = 'amaterasu' becomes ONE 3D fire on the target (its 2D copy is hidden): nothing travels
   from the caster. Timeline: a small flame on one spot of the body (am_spark_ms) -> burns outward over the body and out
   of it (am_grow_ms) -> burns on (am_burn_ms, never thinning) -> folds away (am_end_ms).
   Look = a swarm of flat, hard-edged paper shards: each one a pointed strip of 3 - 5 straight bends, folded along a crease
   (two facets, flat tones out of black / dark slate / catch light), all combed along one flow (outward + up). Shapes
   change every 80 ms (on twos), positions move every tick; a soft DARK halo behind, never a glow.
   The fire sits on the target's real bones when the caller passes the body (ctx.enemies[].body), else on a standing
   figure round its centre, and follows it. Hits: the target (and any enemy inside the fire) every battle.rehit_ticks.
   Split: tick() = the simulation (cheap, no geometry), view(cam) = the shard geometry, once per drawn frame.
   Units: metres, y up. */
(function (G) {
const THREE = G.THREE;
const STYLES = ['off', 'amaterasu'], SPOTS = ['chest', 'head', 'hips', 'feet', 'random'];
const DEF = {am_style: 'off', am_spot: 'chest', am_size_pct: 100, am_spark_pct: 100, am_spark_ms: 280, am_grow_ms: 870, am_burn_ms: 4000, am_end_ms: 500, am_delay_ms: 0,
  am_density_pct: 100, am_shard_pct: 100, am_speed_pct: 100, am_out_pct: 100, am_lash_pct: 100, am_chaos_pct: 100, am_fold_pct: 100, am_halo_pct: 100, am_follow: true,
  am_black: '#000000', am_tone: '#0b171c', am_light: '#29373e'};
const RANGE = {am_size_pct: [10, 500], am_spark_pct: [10, 400], am_spark_ms: [0, 10000], am_grow_ms: [0, 10000], am_burn_ms: [0, 60000], am_end_ms: [0, 10000], am_delay_ms: [0, 10000],
  am_density_pct: [10, 200], am_shard_pct: [20, 400], am_speed_pct: [10, 400], am_out_pct: [0, 300], am_lash_pct: [0, 400], am_chaos_pct: [0, 300], am_fold_pct: [0, 200], am_halo_pct: [0, 200]};
const ENUM = {am_style: STYLES, am_spot: SPOTS}, HEX = /^#[0-9a-f]{6}$/i;
const num = (v, d) => { v = +v; return isFinite(v) ? v : d; };
function norm(c) {
  const o = {}; c = c || {};
  for (const k in DEF) {
    let v = c[k] === undefined ? DEF[k] : c[k];
    if (typeof DEF[k] === 'number') { v = num(v, DEF[k]); if (RANGE[k]) v = Math.max(RANGE[k][0], Math.min(RANGE[k][1], v)); }
    else if (typeof DEF[k] === 'boolean') v = !!v;
    else if (ENUM[k]) { if (ENUM[k].indexOf(v) < 0) v = DEF[k]; }
    else if (!HEX.test(String(v))) v = DEF[k];
    o[k] = v;
  }
  return o;
}
// is this effect (fx) with its fx3d cfg (c) a black flame?
function isFlame(fx, c) { return !!(fx && c && c.am_style === 'amaterasu' && c.render !== 'card'); }

const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), mix = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => { x = b > a ? clamp((x - a) / (b - a), 0, 1) : x >= b ? 1 : 0; return x * x * (3 - 2 * x); };
function rng(seed) { let s = (seed >>> 0) || 1; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const FLAT = {x: 0, y: 0, z: 0, w: 0}, bendRef = () => (G.World3D && G.World3D.BEND) || FLAT;
const H = 1.75;                       // the body height the look was tuned on (m)
const TWOS = 0.08;                    // a shard takes a new shape this often (s)
const MAX_TRI = 42000, MAX_SHARDS = 2600, HALOS = 300;

/* ---------------------------------------------------------------- shaders (flat colour + the planet bend) */
const BEND_GLSL = [
  'uniform vec4 uBend;',
  'vec3 bendP( vec3 p ) {',
  '  if ( uBend.w <= 0.0 ) return p;',
  '  vec2 d = p.xz - uBend.xz; float r = length( d ); if ( r < 1e-5 ) return p;',
  '  float th = r / uBend.w, rr = uBend.w + p.y; vec2 dir = d / r;',
  '  return vec3( uBend.x + dir.x * sin( th ) * rr, cos( th ) * rr - uBend.w, uBend.z + dir.y * sin( th ) * rr );',
  '}'].join('\n');
// shards: opaque; right in front of the camera they thin out through a dot screen (like every 3D FX, without sorting)
const VS = [BEND_GLSL, 'attribute vec3 aCol; varying vec3 vC; varying float vD;',
  'void main() { vC = aCol; vec4 mv = viewMatrix * vec4( bendP( position ), 1.0 ); vD = -mv.z; gl_Position = projectionMatrix * mv; }'].join('\n');
const FS = ['varying vec3 vC; varying float vD;',
  'void main() { float nf = smoothstep( 0.35, 1.8, vD );',
  '  if ( nf < 1.0 ) { vec2 q = mod( floor( gl_FragCoord.xy ), 4.0 ); float m = mod( q.x * 5.0 + q.y * 7.0 + mod( q.x + q.y, 2.0 ) * 8.0, 16.0 ); if ( nf <= ( m + 0.5 ) / 16.0 ) discard; }',
  '  gl_FragColor = vec4( vC, 1.0 ); }'].join('\n');
// halo: soft round darkening
const HVS = [BEND_GLSL, 'attribute vec3 aQ; varying vec3 vQ; varying float vD;',
  'void main() { vQ = aQ; vec4 mv = viewMatrix * vec4( bendP( position ), 1.0 ); vD = -mv.z; gl_Position = projectionMatrix * mv; }'].join('\n');
const HFS = ['uniform vec3 uCol; varying vec3 vQ; varying float vD;',
  'void main() { float r = 1.0 - min( 1.0, length( vQ.xy ) ); gl_FragColor = vec4( uCol, vQ.z * r * r * smoothstep( 0.35, 1.8, vD ) ); }'].join('\n');

/* ---------------------------------------------------------------- where on the body it can burn
   Real bones when the target's body is known: points along every limb / spine bone, with a little flesh round them.
   Else a standing figure round its centre. Every point: {b, p, u, o} or {f}. */
const SKIP = /finger|thumb|index|pinky|middle|ring|toe|hair|skirt|cape|cloth|tail|eye|jaw|brow|lip|lid|tongue|teeth|cheek|nose|^ear|_ear|weapon|blade|prop|twist|_end|nub|^root$|^ik|pole/i;
const STAND = [[0, 0.72, 0], [0, 0.62, 0], [0.09, 0.5, 0.08], [-0.09, 0.5, 0.08], [0, 0.38, 0.11], [0.12, 0.32, -0.06], [-0.12, 0.32, -0.06], [0, 0.2, 0.1], [0, 0.05, 0.1], [0.12, -0.02, 0], [-0.12, -0.02, 0],
  [0.24, 0.45, 0], [-0.24, 0.45, 0], [0.32, 0.25, 0.03], [-0.32, 0.25, 0.03], [0.36, 0.05, 0.08], [-0.36, 0.05, 0.08], [0.13, -0.25, 0.05], [-0.13, -0.25, 0.05], [0.14, -0.45, 0.04], [-0.14, -0.45, 0.04], [0.15, -0.68, 0], [-0.15, -0.68, 0], [0.16, -0.85, 0.06], [-0.16, -0.85, 0.06]];
function bonePoints(body, r) {
  const out = []; if (!body || !body.traverse) return out;
  const seen = new Set();
  body.traverse(o => {
    if (!o.isBone || seen.has(o) || SKIP.test(o.name) || !o.parent || !o.parent.isBone || SKIP.test(o.parent.name)) return; seen.add(o);
    for (let k = 0; k < 3; k++) { const a = r() * 6.283, h = 0.06 + r() * 0.05; out.push({b: o, p: o.parent, u: (k + r()) / 3, o: [Math.cos(a) * h, (r() - 0.5) * 0.06, Math.sin(a) * h]}); }
  });
  return out.length >= 12 ? out.slice(0, 160) : [];
}

/* ---------------------------------------------------------------- one fire
   o = {runner, inst, ctx, c (fx3d cfg), X (lane forward), seed} */
function Flame(o) {
  const c = norm(o.c); this.o = o; this.c = c; this.inst = o.inst; this.fx = (o.inst && o.inst.fx) || {battle: {}}; this.r = rng(o.seed);
  this.t = 0; this.T = -1; this.L = []; this.acc = 0; this.nextLash = 0; this.hitLast = new Map(); this.tickN = 0; this.shown = true; this.sz = c.am_size_pct / 100;
  this.ref = null; this.pts = null; this.C = new THREE.Vector3(); this.gy = num(o.ctx && o.ctx.groundY, 0); this.O = [0, 0, 0]; this.R = 0; this.out = 0; this.z = 0;
  this.wx = 0; this.wz = 0; this.cam = null; this.view0 = null;
  const hex = h => { const q = parseInt(h.slice(1), 16); return [(q >> 16 & 255) / 255, (q >> 8 & 255) / 255, (q & 255) / 255]; };
  const k = hex(c.am_black), b = hex(c.am_tone), l = hex(c.am_light); this.pal = [k, k.map((v, i) => mix(v, b[i], 0.28)), b, l]; this.crease = l.map(v => Math.min(1, v * 1.5 + 0.06));
  const sc = o.scene || (o.runner && o.runner.o.scene); this.scene = sc;
  this.pos = new Float32Array(MAX_TRI * 9); this.col = new Float32Array(MAX_TRI * 9); this.g = new THREE.BufferGeometry();
  this.g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); this.g.setAttribute('aCol', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage)); this.g.setDrawRange(0, 0);
  this.mat = new THREE.ShaderMaterial({vertexShader: VS, fragmentShader: FS, uniforms: {uBend: {value: bendRef()}}, side: THREE.DoubleSide});
  this.m = new THREE.Mesh(this.g, this.mat); this.m.frustumCulled = false; this.m.name = 'amaterasu'; sc.add(this.m);
  this.hp = new Float32Array(HALOS * 18); this.hq = new Float32Array(HALOS * 18); this.hg = new THREE.BufferGeometry();
  this.hg.setAttribute('position', new THREE.BufferAttribute(this.hp, 3).setUsage(THREE.DynamicDrawUsage)); this.hg.setAttribute('aQ', new THREE.BufferAttribute(this.hq, 3).setUsage(THREE.DynamicDrawUsage)); this.hg.setDrawRange(0, 0);
  this.hmat = new THREE.ShaderMaterial({vertexShader: HVS, fragmentShader: HFS, uniforms: {uBend: {value: bendRef()}, uCol: {value: new THREE.Color(this.pal[0][0], this.pal[0][1], this.pal[0][2])}}, transparent: true, depthWrite: false, side: THREE.DoubleSide});
  this.hm = new THREE.Mesh(this.hg, this.hmat); this.hm.frustumCulled = false; this.hm.renderOrder = 2; sc.add(this.hm);
  this.pick(o.ctx); if (c.am_delay_ms <= 0) this.start(o.ctx);
}
// the target: the enemy the caster aims at (its entry nearest to the aim point). No lock-on = the enemy they are looking
// at (LOOK_DEG either side of their facing, within LOOK_M; closest to the middle wins). Nobody there = a spot in front
const LOOK_DEG = 40, LOOK_M = 30;
function looked(ctx, X) {
  if (!X) return null; const L = Math.hypot(X.x, X.z) || 1; let b = null, bs = 1e9;
  for (const e of ctx.enemies || []) { const dx = e.centre.x - ctx.centre.x, dz = e.centre.z - ctx.centre.z, d = Math.hypot(dx, dz) || 1e-6, a = Math.acos(clamp((dx * X.x + dz * X.z) / L / d, -1, 1)) * 57.296;
    if (d > LOOK_M || (a > LOOK_DEG && d > 1.2)) continue; const q = a + d * 0.8; if (q < bs) { bs = q; b = e; } }
  return b && b.centre;
}
Flame.prototype.pick = function (ctx) {
  if (!ctx) return; const t = (ctx.target && ctx.target.centre) || looked(ctx, ctx.facing || this.o.X); this.gy = num(ctx.groundY, this.gy); this.ref = null;
  if (t) { let e0 = null, d0 = 1e9; for (const e of ctx.enemies || []) { const d = e.centre.distanceToSquared(t); if (d < d0) { d0 = d; e0 = e; } } if (e0 && d0 < 4) { this.ref = e0.ref; if (e0.ground != null) this.gy = e0.ground; } this.C.copy(t); }
  else { const X = ctx.facing || this.o.X || {x: 1, z: 0}, L = Math.hypot(X.x, X.z) || 1; this.C.set(ctx.centre.x + X.x / L * 4, ctx.centre.y, ctx.centre.z + X.z / L * 4); }
  const dx = this.C.x - ctx.centre.x, dz = this.C.z - ctx.centre.z, d = Math.hypot(dx, dz) || 1; this.wx = dx / d; this.wz = dz / d;   // leans away from the caster
};
Flame.prototype.start = function (ctx) {
  this.pick(ctx); this.T = 0;
  const r = this.r, e = (ctx && ctx.enemies || []).find(q => q.ref === this.ref); this.body = e && e.body; this.pts = bonePoints(this.body, r); this.bones = this.pts.length > 0;
  if (!this.bones) for (let k = 0; k < 3; k++) STAND.forEach(p => { const a = Math.atan2(this.wx, this.wz) + Math.PI, x = p[0] + (r() - 0.5) * 0.12, z = p[2] + (r() - 0.5) * 0.12; this.pts.push({f: [x * Math.cos(a) + z * Math.sin(a), p[1] + (r() - 0.5) * 0.12, z * Math.cos(a) - x * Math.sin(a)]}); });
  this.P = new Float32Array(this.pts.length * 3); this.track(ctx, true);
  // the spot it starts on: the point nearest to it on the side the caster looks at
  const s = this.c.am_spot, y = s === 'head' ? 0.65 : s === 'hips' ? 0.05 : s === 'feet' ? -0.8 : 0.2, tx = this.C.x - this.wx * 0.3, ty = this.C.y + y, tz = this.C.z - this.wz * 0.3; let b = 0, bd = 1e9;
  if (s === 'random') b = Math.min(this.pts.length - 1, r() * this.pts.length | 0);
  else for (let i = 0; i < this.pts.length; i++) { const d = Math.hypot(this.P[i * 3] - tx, this.P[i * 3 + 1] - ty, this.P[i * 3 + 2] - tz); if (d < bd) { bd = d; b = i; } }
  this.k0 = b; this.O = [this.P[b * 3], this.P[b * 3 + 1], this.P[b * 3 + 2]]; this.nextLash = this.c.am_spark_ms / 1000 + 0.12;
  this.set(0); for (let k = 0; k < 30; k++) this.sim(0.016, false);   // it is simply there: already burning on its first frame
};
Flame.prototype.track = function (ctx, first) {
  const e = this.ref != null && ctx && (ctx.enemies || []).find(q => q.ref === this.ref);
  if ((e && this.c.am_follow) || (e && first)) { this.C.copy(e.centre); if (e.ground != null) this.gy = e.ground; }
  let P = this.P; const C = this.C, hold = !first && (!this.c.am_follow || (this.bones && !e));   // it lost its target (K.O., blinked out): it burns on where it is
  if (hold) return;
  if (this.bones && e && e.body && e.body !== this.body) {   // the target changed body mid-burn (transformation): burn on the new one
    this.body = e.body; const q = bonePoints(e.body, this.r); if (q.length) { this.pts = q; P = this.P = new Float32Array(q.length * 3); this.k0 = null; this.L.forEach(l => { l.pin = -1; }); } }
  for (let i = 0; i < this.pts.length; i++) { const q = this.pts[i];
    if (q.f) { P[i * 3] = C.x + q.f[0]; P[i * 3 + 1] = C.y + q.f[1]; P[i * 3 + 2] = C.z + q.f[2]; continue; }
    const a = q.p.matrixWorld.elements, b = q.b.matrixWorld.elements;
    P[i * 3] = mix(a[12], b[12], q.u) + q.o[0]; P[i * 3 + 1] = mix(a[13], b[13], q.u) + q.o[1]; P[i * 3 + 2] = mix(a[14], b[14], q.u) + q.o[2]; }
  if (this.k0 == null && !first) { let bd = 1e9; for (let i = 0; i < this.pts.length; i++) { const d = Math.hypot(P[i * 3] - this.O[0], P[i * 3 + 1] - this.O[1], P[i * 3 + 2] - this.O[2]); if (d < bd) { bd = d; this.k0 = i; } } }
  if (this.k0 != null) { const b = this.k0; this.O = [P[b * 3], P[b * 3 + 1], P[b * 3 + 2]]; }
};
// the fire's size at time T (s after it lit): R = how far it has burned from its spot, z = 0..1 small flame -> full fire
Flame.prototype.set = function (T) {
  const c = this.c, s = c.am_spark_ms / 1000, g = Math.max(0.001, c.am_grow_ms / 1000), k = c.am_spark_pct / 100;
  this.R = 0.07 * k + 0.05 * k * ss(0, s, T) + 1.55 * Math.pow(ss(s, s + g, T), 1.15); this.z = clamp(this.R / 1.25, 0, 1);
  this.out = (mix(0.3, 1, ss(s * 0.9, s + g * 0.37, T)) - 0.22 * ss(s + g * 0.8, s + g * 1.6, T)) * c.am_out_pct / 100;
  this.lenK = Math.max(mix(0.15, 0.72, Math.pow(this.z, 0.75)), 0.15 * k) * c.am_shard_pct / 100; this.spK = mix(0.2, 0.8, Math.pow(this.z, 0.8)) * c.am_speed_pct / 100; this.rate = mix(420, 3900, this.z) * c.am_density_pct / 100;
};
// the flow at a point (metres of the tuned size, from the spot): outward + up + a slow writhe. -> F (unit)
const F = [0, 0, 0];
Flame.prototype.flow = function (x, y, z, t) {
  const d = Math.sqrt(x * x + y * y + z * z) + 0.12, g = this.out * Math.min(1, 0.25 + d / 0.7) / d, n = (0.12 + 0.18 * Math.min(1, this.z * 2.5)) * this.c.am_chaos_pct / 100, a = x * 1.1, b = (y + 1) * 1.1, e = z * 1.1;
  const lean = mix(-0.45, 0.18, Math.min(1, this.z * 2.5));   // the small flame licks off the skin toward the caster, the full fire leans away
  const h = g * (y < 0 ? 1.6 : 1.2), up = y < 0 ? 0.85 : 1;   // low tongues sweep out along the floor instead of shooting into it
  const fx = x * h + this.wx * lean + n * (Math.sin(b * 2.1 + t * 2.3 + 1.3) + Math.sin(e * 1.7 - t * 1.9 + b * 3.3) * 0.6);
  const fy = y * g * up + 0.75 + n * (Math.sin(a * 1.9 - t * 2.1 + 4) * 0.7 + Math.sin(e * 2.7 + t * 1.3) * 0.4);
  const fz = z * h + this.wz * lean + n * (Math.sin(a * 2.3 + t * 1.7 + 2) + Math.sin(b * 2.9 - t * 2.7) * 0.6);
  const L = Math.sqrt(fx * fx + fy * fy + fz * fz) || 1; F[0] = fx / L; F[1] = fy / L; F[2] = fz / L;
};
// a shard; x y z = its root, in tuned metres from the spot
Flame.prototype.shard = function (x, y, z, pin) {
  const r = this.r, big = r(), len = (big < 0.55 ? mix(0.06, 0.2, r()) : big < 0.9 ? mix(0.2, 0.45, r()) : mix(0.5, 1, r())) * H * this.lenK, asp = mix(1.4, 2.7, Math.pow(r(), 1.6));
  return {x, y, z, pin, a: 0, life: mix(0.24, 0.64, r()), len, w: len / asp / 2, sd: r() * 1e9 | 0, hook: (r() - 0.5) * (r() < 0.3 ? 2.4 : 0.6), v: mix(1.5, 3, r()) * H * this.spK, n: len > 0.35 ? 5 : len > 0.18 ? 4 : 3, key: -1, g: null, tn: 0};
};
Flame.prototype.around = function () { const r = this.r, a = r() * 6.283, y = r() * 2 - 1, q = Math.sqrt(1 - y * y), d = Math.pow(r(), 0.6) * this.R * 0.75; return [Math.cos(a) * q * d * 0.85, y * d * 0.9, Math.sin(a) * q * d * 0.85]; };
Flame.prototype.sim = function (dt, lashes) {
  const r = this.r, s = this.sz, P = this.P, O = this.O, L = this.L, t = this.T + (this.warm = (this.warm || 0) + (lashes === false ? dt : 0));
  // the burnt part of the body: every point the fire has reached
  const S = this.S || (this.S = []); S.length = 0; const R2 = this.R * this.R * s * s;
  for (let i = 0; i < this.pts.length; i++) { const dx = P[i * 3] - O[0], dy = P[i * 3 + 1] - O[1], dz = P[i * 3 + 2] - O[2]; if (dx * dx + dy * dy + dz * dz <= R2) S.push(i); }
  if (!S.length) S.push(this.k0);
  const root = i => [(P[i * 3] - O[0]) / s, (P[i * 3 + 1] - O[1]) / s, (P[i * 3 + 2] - O[2]) / s];
  if (!this.ending) {
    this.acc += this.rate * (0.88 + 0.2 * Math.sin(t * 5.1 + Math.sin(t * 2.3) * 2)) * dt;
    while (this.acc > 1) { this.acc--; if (L.length >= MAX_SHARDS) continue; const i = S[r() * S.length | 0], p = root(i);
      if (r() < 0.4) L.push(this.shard(p[0], p[1], p[2], i)); else { const q = this.around(), f = 0.09 * (1 - Math.min(1, this.z * 2.5)); L.push(this.shard(p[0] + q[0] - this.wx * f, p[1] + q[1], p[2] + q[2] - this.wz * f, -1)); } }
    // lashes: a tongue torn into a broken chain, at uneven times, sides and lengths
    if (lashes !== false && this.c.am_lash_pct > 0 && this.T > this.nextLash) {
      this.nextLash = this.T + mix(0.1, 0.34, r()) * 0.6 / (this.c.am_lash_pct / 100); const p = root(S[r() * S.length | 0]), q = this.around(), k = 3 + r() * 4 | 0, sc = mix(0.9, 1.5, r()), v = mix(2, 3.4, r()) * H * this.spK, lf = mix(0.5, 1, r());
      let x = p[0] + q[0], y = p[1] + q[1], z = p[2] + q[2];
      for (let i = 0; i < k; i++) { const h = this.shard(x, y, z, -1); h.v = v * (1 - 0.05 * i); h.life = lf * 0.85 + r() * 0.1; h.len = mix(0.18, 0.5, r()) * H * this.lenK * sc * (1 - i / k * 0.6); h.w = h.len / mix(1.4, 2.7, r()) / 2; h.n = 5; L.push(h);
        this.flow(x, y, z, t); x += F[0] * h.len * 1.15; y += F[1] * h.len * 1.15; z += F[2] * h.len * 1.15; } }
  }
  const mv = this.mvx || 0, mvy = this.mvy || 0, mvz = this.mvz || 0; let n = 0;   // the spot moved: loose shards stay where they are in the world (they trail)
  for (let i = 0; i < L.length; i++) { const q = L[i]; q.a += dt; if (q.a >= q.life) continue;
    if (q.pin >= 0) { const p = root(q.pin); q.x = p[0]; q.y = p[1]; q.z = p[2]; }
    else { this.flow(q.x, q.y, q.z, t); const d = q.v * dt / (1 + q.a * 1.4); q.x += F[0] * d - mv; q.y += F[1] * d - mvy; q.z += F[2] * d - mvz; }
    L[n++] = q; }
  L.length = n;
};
Flame.prototype.tick = function (ctx, dt) {
  this.ctx = ctx || this.ctx; this.t += dt; if (dt > 0) this.tickN++;
  if (this.T < 0) { if (this.t * 1000 < this.c.am_delay_ms) return true; this.start(ctx); return true; }
  if (!(dt > 0)) return true;   // hit-stop: the fire holds its breath too
  const O0 = this.O; this.track(ctx, false); this.mvx = (this.O[0] - O0[0]) / this.sz; this.mvy = (this.O[1] - O0[1]) / this.sz; this.mvz = (this.O[2] - O0[2]) / this.sz;
  this.T += dt; const burn = (this.c.am_spark_ms + this.c.am_grow_ms + this.c.am_burn_ms) / 1000, end = this.c.am_end_ms / 1000; this.set(this.T);
  if (this.T > burn) { const u = end > 0 ? (this.T - burn) / end : 1; this.rate *= Math.max(0, 1 - u); this.lenK *= Math.max(0.2, 1 - 0.8 * u); if (u >= 1) this.ending = true; }
  this.sim(dt); if (!this.ending) this.hits();
  return !(this.ending && !this.L.length);
};
/* the burn: the target it sits on, and any enemy the fire reaches, once every battle.rehit_ticks (0 = once). A defended
   contact (dodge, parry, blink) is not used up */
Flame.prototype.hits = function () {
  const R = this.o.runner, ctx = this.ctx, b = this.fx.battle; if (!R || !ctx || !b || !b.deals_damage || !this.inst || !((b.armed == null ? 1 : +b.armed) >= 0.5)) return;
  const every = Math.max(0, +b.rehit_ticks || 0), gm = this.inst.ab_g || 1, rad = this.R * this.sz * 0.75;
  for (const e of ctx.enemies || []) {
    if (!e || !e.centre) continue; const l = this.hitLast.get(e.ref); if (l != null && (!every || this.tickN - l < every)) continue;
    const dx = e.centre.x - this.O[0], dy = e.centre.y - this.O[1], dz = e.centre.z - this.O[2];
    if (!(this.ref != null && e.ref === this.ref && this.c.am_follow) && Math.hypot(dx, dy, dz) > rad + (e.r || 0.45)) continue;
    const X = this.o.X || {x: 1, z: 0}, h = Math.hypot(this.wx, this.wz) || 1, d = {x: this.wx / h, y: 0, z: this.wz / h};
    R.curEnemy = e; R.defended = 0; R.landed = 0; R._ebDir = d;
    try { R.host.onHit(this.inst, (+b.damage || 0) * gm, d.x * X.x + d.z * X.z, 0, (+b.knockback || 0) * gm); } catch (err) { console.error('flame3d hit', err); }
    R._ebDir = null; R.curEnemy = null; if (R.defended > 0 && !R.landed) continue;
    this.hitLast.set(e.ref, this.tickN);
  }
};

/* ---------------------------------------------------------------- drawing: one folded shard -> flat triangles
   S = its spine (straight bends along the flow), then at every bend a left edge, the raised crease, a right edge. The
   triangles are kept on the shard, relative to its root, and only rebuilt when it takes its next shape. */
const LT = [-0.434, 0.724, 0.483], sX = new Float32Array(24), eL = new Float32Array(24), eC = new Float32Array(24), eR = new Float32Array(24);
Flame.prototype.build = function (q, cp, cf, t) {
  const s = this.sz, O = this.O, r = rng(q.sd + (Math.floor(t / TWOS) * 7919 | 0)), n = q.n, u = q.a / q.life, birth = q.a < 0.045, left = q.life - q.a, death = left < 0.12 ? Math.max(0.12, left / 0.12) : 1;
  const len = q.len * (1 + u * 0.6) * (birth ? 0.75 : 1), w = q.w * (birth ? 0.55 : 1) * death, fl = (this.gy + 0.015 - O[1]) / s;
  let x = q.x, y = Math.max(fl, q.y), z = q.z; sX[0] = x; sX[1] = y; sX[2] = z;
  for (let i = 0; i < n; i++) { this.flow(x, y, z, t); const a = q.hook * (i / n) * (i / n), c = Math.cos(a), v = Math.sin(a), k = (cf[0] * F[0] + cf[1] * F[1] + cf[2] * F[2]) * (1 - c);   // hooks round the view axis
    const dx = F[0] * c + (cf[1] * F[2] - cf[2] * F[1]) * v + cf[0] * k, dy = F[1] * c + (cf[2] * F[0] - cf[0] * F[2]) * v + cf[1] * k, dz = F[2] * c + (cf[0] * F[1] - cf[1] * F[0]) * v + cf[2] * k;
    x += dx * len / n; y = Math.max(fl, y + dy * len / n); z += dz * len / n; const j = (i + 1) * 3; sX[j] = x; sX[j + 1] = y; sX[j + 2] = z; }
  const belly = 0.25 + r() * 0.4, asym = 0.3 + r() * 0.4, tw = (r() - 0.5) * 1.5 + Math.sin(t * 17 + q.sd) * 0.25, ct = Math.cos(tw), st = Math.sin(tw), fold = (0.5 * (0.6 + death * 0.4) + (1 - death) * 1.2) * this.c.am_fold_pct / 100 * (r() < 0.5 ? -1 : 1);
  const pointed = r() < 0.7, neck = n > 3 && r() < 0.45 ? 1 + (r() * (n - 1) | 0) : -1, cx = (cp[0] - O[0]) / s, cy = (cp[1] - O[1]) / s, cz = (cp[2] - O[2]) / s;
  for (let i = 0; i <= n; i++) { const j = i * 3, a = Math.max(0, i - 1) * 3, b = Math.min(n, i + 1) * 3; let dx = sX[b] - sX[a], dy = sX[b + 1] - sX[a + 1], dz = sX[b + 2] - sX[a + 2], L = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1; dx /= L; dy /= L; dz /= L;
    const vx = cx - sX[j], vy = cy - sX[j + 1], vz = cz - sX[j + 2]; let ax = dy * vz - dz * vy, ay = dz * vx - dx * vz, az = dx * vy - dy * vx; L = Math.sqrt(ax * ax + ay * ay + az * az); if (L < 1e-6) { ax = 1; ay = az = 0; L = 1; } ax /= L; ay /= L; az /= L;
    const nx = ay * dz - az * dy, ny = az * dx - ax * dz, nz = ax * dy - ay * dx, px = ax * ct + nx * st, py = ay * ct + ny * st, pz = az * ct + nz * st, mx = nx * ct - ax * st, my = ny * ct - ay * st, mz = nz * ct - az * st;   // turned about its own length
    const v = i / n; let k = v < belly ? Math.pow(v / belly, 0.75) : Math.pow(Math.max(0, 1 - (v - belly) / (1 - belly)), 0.85); if (!pointed && i === 0) k = 0.45;
    const inner = i > 0 && i < n, j1 = inner ? 0.62 + r() * 0.65 : 1, j2 = inner ? 0.62 + r() * 0.65 : 1; k *= w; if (i === neck) k *= 0.22;
    const h = inner ? k * fold : 0, l = k * asym * j1, g = -k * (1 - asym) * j2;
    eC[j] = sX[j] + mx * h; eC[j + 1] = sX[j + 1] + my * h; eC[j + 2] = sX[j + 2] + mz * h; eL[j] = sX[j] + px * l; eL[j + 1] = sX[j + 1] + py * l; eL[j + 2] = sX[j + 2] + pz * l; eR[j] = sX[j] + px * g; eR[j + 1] = sX[j + 1] + py * g; eR[j + 2] = sX[j + 2] + pz * g; }
  // triangles
  const small = q.len < 0.13 * H, bias = q.sd % 6 === 0 ? 1 : q.sd % 6 < 4 ? -1 : 0, crease = !small && q.len >= 0.35 * H && r() < 0.3, cap = n * 36 + (crease ? n * 18 : 0);
  if (!q.g || q.g.length < cap) { q.g = new Float32Array(cap); q.c = new Uint8Array(cap / 9); }
  const V = q.g, K = q.c; let o = 0, tn = 0; const bx = q.x, by = q.y, bz = q.z;
  const put = (A, i) => { V[o++] = A[i] - bx; V[o++] = A[i + 1] - by; V[o++] = A[i + 2] - bz; };
  const tone = (A, a, B, b, C, c) => { if (small) return clamp(bias, 0, 3); const ux = B[b] - A[a], uy = B[b + 1] - A[a + 1], uz = B[b + 2] - A[a + 2], wx = C[c] - A[a], wy = C[c + 1] - A[a + 1], wz = C[c + 2] - A[a + 2]; let x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx; const L = Math.sqrt(x * x + y * y + z * z) || 1;
    let d = (x * LT[0] + y * LT[1] + z * LT[2]) / L; if (x * (cx - A[a]) + y * (cy - A[a + 1]) + z * (cz - A[a + 2]) < 0) d = -d; return clamp((d > 0.84 ? 3 : d > 0.5 ? 2 : d > 0.15 ? 1 : 0) + bias, 0, 3); };
  for (let i = 0; i < n; i++) { const a = i * 3, b = a + 3, k1 = tone(eL, a, eC, a, eC, b), k2 = tone(eC, a, eR, a, eR, b);
    put(eL, a); put(eC, a); put(eC, b); K[tn++] = k1; put(eL, a); put(eC, b); put(eL, b); K[tn++] = k1; put(eC, a); put(eR, a); put(eR, b); K[tn++] = k2; put(eC, a); put(eR, b); put(eC, b); K[tn++] = k2; }
  if (crease) for (let i = 0; i < n; i++) { const a = i * 3, b = a + 3, e = 0.012;   // a hair of light along the fold
    const ax = eC[a] - cf[0] * e, ay = eC[a + 1] - cf[1] * e, az = eC[a + 2] - cf[2] * e, x2 = eC[b] - cf[0] * e, y2 = eC[b + 1] - cf[1] * e, z2 = eC[b + 2] - cf[2] * e, h1 = i ? 0.06 : 0, h2 = i + 1 < n ? 0.06 : 0;
    const lx = ax + (eL[a] - eC[a]) * h1, ly = ay + (eL[a + 1] - eC[a + 1]) * h1, lz = az + (eL[a + 2] - eC[a + 2]) * h1, mx = x2 + (eL[b] - eC[b]) * h2, my = y2 + (eL[b + 1] - eC[b + 1]) * h2, mz = z2 + (eL[b + 2] - eC[b + 2]) * h2;
    [ax, ay, az, lx, ly, lz, mx, my, mz, ax, ay, az, mx, my, mz, x2, y2, z2].forEach((v, k) => { V[o++] = v - (k % 3 === 0 ? bx : k % 3 === 1 ? by : bz); }); K[tn++] = 4; K[tn++] = 4; }
  q.tn = tn;
};
const _d = new THREE.Vector3();
Flame.prototype.view = function (cam) {
  if (!this.shown || !cam || this.T < 0) { this.m.visible = this.hm.visible = false; return; }
  this.m.visible = true; cam.getWorldDirection(_d); const cf = [_d.x, _d.y, _d.z], cp = [cam.position.x, cam.position.y, cam.position.z], s = this.sz, O = this.O, t = this.T + (this.warm || 0), L = this.L;
  // paused and nothing turned: the last picture still stands
  const v0 = this.view0, turned = !v0 || cf[0] * v0[0] + cf[1] * v0[1] + cf[2] * v0[2] < 0.99;
  if (!turned && this.viewT === t && this.viewN === L.length) { this.hm.visible = this.c.am_halo_pct > 0 && L.length > 0; return; }
  if (turned) this.view0 = cf; this.viewT = t; this.viewN = L.length;
  const P = this.pos, C = this.col, pal = this.pal; let o = 0, tri = 0;
  for (const q of L) {
    const key = Math.floor((t + (q.sd & 3) * 0.02) / TWOS); if (turned || key !== q.key || q.a < 0.06 || q.life - q.a < 0.12) { q.key = key; this.build(q, cp, cf, t); }
    if (tri + q.tn > MAX_TRI) break;
    const f = q.pin >= 0 && q.sd % 3 ? 0.06 : 0, x = O[0] + (q.x - cf[0] * f) * s, y = O[1] + (q.y - cf[1] * f) * s, z = O[2] + (q.z - cf[2] * f) * s, V = q.g; let i = 0;   // some clinging shards lie over the body, not in it
    for (let k = 0; k < q.tn; k++, tri++) { const c = q.c[k] > 3 ? this.crease : pal[q.c[k]];
      for (let j = 0; j < 3; j++) { P[o] = x + V[i++] * s; C[o++] = c[0]; P[o] = y + V[i++] * s; C[o++] = c[1]; P[o] = z + V[i++] * s; C[o++] = c[2]; } }
  }
  const up = (g, n, names) => { g.setDrawRange(0, n); names.forEach(a => { const A = g.attributes[a]; A.updateRange.offset = 0; A.updateRange.count = Math.max(3, n * 3); A.needsUpdate = true; }); };
  up(this.g, tri * 3, ['position', 'aCol']);
  // halo: soft dark discs behind a spread of the shards
  const hk = this.c.am_halo_pct / 100; this.hm.visible = hk > 0 && L.length > 0; if (!this.hm.visible) return;
  _d.set(0, 1, 0).applyQuaternion(cam.quaternion); const ux = _d.x, uy = _d.y, uz = _d.z; _d.set(1, 0, 0).applyQuaternion(cam.quaternion); const rx = _d.x, ry = _d.y, rz = _d.z, HP = this.hp, HQ = this.hq, far = this.R * 2.2 + 0.2, every = this.z < 0.3 ? 5 : 6; let h = 0;
  for (const q of L) { if (h >= HALOS * 18) break; if (q.sd % every || q.x * q.x + q.y * q.y + q.z * q.z > far * far) continue; const R = (0.16 + 0.5 * this.z) * s, b = 0.35 * this.z * s, a = mix(0.2, 0.13, this.z) * hk * Math.sin(Math.PI * q.a / q.life) * ss(0, R * 0.8, O[1] + q.y * s - this.gy), x = O[0] + q.x * s + cf[0] * b, y = O[1] + q.y * s + cf[1] * b, z = O[2] + q.z * s + cf[2] * b;
    for (const e of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { HP[h] = x + (rx * e[0] + ux * e[1]) * R; HQ[h++] = e[0]; HP[h] = y + (ry * e[0] + uy * e[1]) * R; HQ[h++] = e[1]; HP[h] = z + (rz * e[0] + uz * e[1]) * R; HQ[h++] = a; } }
  up(this.hg, h / 3, ['position', 'aQ']);
};
Flame.prototype.setVisible = function (v) { this.shown = v; if (!v) this.m.visible = this.hm.visible = false; };
Flame.prototype.dispose = function () { [this.m, this.hm].forEach(m => { if (m.parent) m.parent.remove(m); }); this.g.dispose(); this.hg.dispose(); this.mat.dispose(); this.hmat.dispose(); this.L.length = 0; };
Flame.prototype.worldFx = function () { return []; };   // it burns, it does not dig

// how long a fire with these settings lives (ms), for FX Studio 3D's preview tail
function lengthMs(c) { const o = norm(c); return o.am_delay_ms + o.am_spark_ms + o.am_grow_ms + o.am_burn_ms + o.am_end_ms + 1100; }

const PRESETS = [{name: 'Amaterasu', group: 'Black flames 3D', desc: 'Black fire out of nowhere: a small flame is suddenly on the target, burns outward over the whole body and keeps burning on it, folded like black paper. Nothing travels from the caster',
  effects: [{prim: 'sprite', name: 'Amaterasu', tag: 'flame', anchor: 'target', offset: [0, 0], start_frame: 2, end_frame: 3, life_ticks: 60, motion: {kind: 'static'}, blend: 'normal', color: {mode: 'solid', c1: '#0b171c'},
    params: {shape: 'orb', radius: 2, hot: false, fade: true}, battle: {deals_damage: true, damage: 2, pierce: true, rehit_ticks: 24, knockback: 0, blockable: false, deflectable: false, armed: 1}, fx3d: {am_style: 'amaterasu'}}]}];

G.FLAME3D = {DEF, RANGE, ENUM, STYLES, SPOTS, PRESETS, norm, isFlame, lengthMs, Flame};
})(window);

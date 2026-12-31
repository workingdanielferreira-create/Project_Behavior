'use strict';
/* Library slash FX (Mr D 2026-12-31: "make the sword swing slash effects, actual fx I can use from the effects library too").
   An effect with fx3d.sl_style set to a slash style (slashfx3d.js STYLES) is a free-standing slash: no weapon needed, any
   character, any action. It lays the same samples a real swing lays along a cut of its own and draws them with the same
   builders, so a library slash looks exactly like that style's weapon swing slash. Shared by the game and FX Studio 3D
   through fx3d.js, like flame3d.js: tick(ctx, dt) simulates, draws and hits; its 2D copy is hidden.
   Placed by the effect's own anchor / offset / tilt / yaw / pitch / size. sl_cut = which way it sweeps, sl_travel_m_s > 0 =
   it flies forward as a crescent wave, sl_count > 1 = a flurry (each cut re-angled and re-timed by seed: never even).
   PAINTED (Mr D 2026-12-31: "make them paintable... move the way that I want them to move"): with a drawn path on the
   effect (fx3d.path, drawpath.js) the cut IS that line: its outer edge follows what was painted, on the path's own
   clock (snap, wait, eases, wait at the end, copies, checkpoints); reach / cut / arc / flight are then not used.
   Units: metres, y up; times in ms. */
(function (G) {
const THREE = G.THREE;
const CUTS = [['rl', 'sweep right to left'], ['lr', 'sweep left to right'], ['down', 'overhead, down'], ['up', 'upward'],
  ['diag_down', 'diagonal, falling'], ['diag_up', 'diagonal, rising'], ['spin', 'full spin round']];
const DEF = {sl_style: 'off', sl_cut: 'rl', sl_radius_m: 1.8, sl_width_m: 0.75, sl_arc_deg: 170, sl_sweep_ms: 140, sl_lasts_ms: 220, sl_delay_ms: 0,
  sl_count: 1, sl_gap_ms: 90, sl_vary_pct: 100, sl_travel_m_s: 0, sl_range_m: 10, sl_follow: true, sl_glow: false, sl_alpha_pct: 90, sl_core_pct: 30,
  sl_shade_pct: 55, sl_depth_m: 0, sl_line_pct: 100, sl_traits: {}};
const RANGE = {sl_radius_m: [0.2, 30], sl_width_m: [0.02, 12], sl_arc_deg: [20, 360], sl_sweep_ms: [20, 2000], sl_lasts_ms: [30, 3000], sl_delay_ms: [0, 10000],
  sl_count: [1, 12], sl_gap_ms: [0, 3000], sl_vary_pct: [0, 300], sl_travel_m_s: [0, 200], sl_range_m: [0.5, 100], sl_alpha_pct: [0, 100], sl_core_pct: [0, 100],
  sl_shade_pct: [0, 100], sl_depth_m: [0, 2], sl_line_pct: [0, 400]};
const styles = () => (G.SLASHFX3D && G.SLASHFX3D.STYLES) || ['band'];
const num = (v, d) => { v = +v; return isFinite(v) ? v : d; };
function norm(c) {
  const o = {}; c = c || {};
  for (const k in DEF) {
    let v = c[k] === undefined ? DEF[k] : c[k];
    if (typeof DEF[k] === 'number') { v = num(v, DEF[k]); if (RANGE[k]) v = Math.max(RANGE[k][0], Math.min(RANGE[k][1], v)); }
    else if (typeof DEF[k] === 'boolean') v = !!v;
    o[k] = v;
  }
  if (o.sl_style !== 'off' && styles().indexOf(o.sl_style) < 0) o.sl_style = 'off';
  if (!CUTS.some(x => x[0] === o.sl_cut)) o.sl_cut = 'rl';
  o.sl_count = Math.round(o.sl_count);
  if (!o.sl_traits || typeof o.sl_traits !== 'object') o.sl_traits = {};
  return o;
}
// is this effect (fx) with its fx3d cfg (c) a library slash?
function isSlash(fx, c) { return !!(fx && c && c.sl_style && c.sl_style !== 'off' && c.render !== 'card' && styles().indexOf(c.sl_style) >= 0); }

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
function rng(seed) { let s = (seed >>> 0) || 1; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
// a swing's sweep: slow wind, fast middle, easing out (inv = the time a point of the arc is reached)
const ease = u => u * u * (3 - 2 * u), inv = s => 0.5 - Math.sin(Math.asin(1 - 2 * s) / 3);
// how long one cut's samples stay on screen after they are laid
function lifeOf(c, T) { const SX = G.SLASHFX3D; return c.sl_lasts_ms + (SX && SX.extraMs ? SX.extraMs(c.sl_style, T, c.sl_lasts_ms) : 0); }

/* o = {runner, inst, ctx, c (fx3d cfg), rgb, P (where), q (how it is turned), X (lane forward), size, seed} */
function Slash(o) {
  const c = norm(o.c), SX = G.SLASHFX3D; this.o = o; this.c = c; this.inst = o.inst; this.fx = (o.inst && o.inst.fx) || {battle: {}};
  this.t = 0; this.tickN = 0; this.shown = true; this.T = SX.traits(c.sl_style, c.sl_traits); this.life = lifeOf(c, this.T);
  const sz = o.size > 0 ? o.size : 1; this.R = c.sl_radius_m * sz; this.W = c.sl_width_m * sz; this.range = c.sl_range_m * sz; this.speed = c.sl_travel_m_s * sz;
  this.C = o.P.clone(); this.C0 = o.ctx && o.ctx.centre ? o.ctx.centre.clone() : null; this.off = new THREE.Vector3();
  this.F = new THREE.Vector3(1, 0, 0).copy(o.X || {x: 1, y: 0, z: 0}).setY(0).normalize(); if (this.F.lengthSq() < 0.5) this.F.set(1, 0, 0);
  const Y = new THREE.Vector3(0, 1, 0), S = new THREE.Vector3().crossVectors(this.F, Y);   // the fighter's right
  const F = this.F.clone().applyQuaternion(o.q), U = Y.applyQuaternion(o.q); S.applyQuaternion(o.q); this.F.copy(F).setY(0).normalize(); if (this.F.lengthSq() < 0.5) this.F.copy(F).normalize();
  const r = rng(o.seed), vary = c.sl_vary_pct / 100, V = new THREE.Vector3(); this.cuts = [];
  const flip = {rl: 'lr', lr: 'rl', down: 'up', up: 'down', diag_down: 'diag_up', diag_up: 'diag_down', spin: 'spin'};
  let t0 = c.sl_delay_ms;
  for (let i = 0; i < c.sl_count; i++) {
    const cut = i % 2 && c.sl_cut !== 'spin' ? flip[c.sl_cut] : c.sl_cut;
    if (cut === 'rl') V.copy(S).negate(); else if (cut === 'lr') V.copy(S); else if (cut === 'down') V.copy(U).negate(); else if (cut === 'up') V.copy(U);
    else if (cut === 'diag_down') V.copy(U).add(S).negate(); else if (cut === 'diag_up') V.copy(U).sub(S); else V.copy(S).negate();
    V.normalize();
    // a flurry never cuts the same way twice: rolled about the forward axis, tipped, resized, unevenly timed
    const k = i ? vary : vary * 0.35, roll = (r() - 0.5) * 1.9 * k + (cut === 'rl' ? -0.95 : cut === 'lr' ? 0.95 : 0), tip = (r() - 0.5) * 0.7 * k;
    const u = F.clone(), v = V.clone().applyAxisAngle(F, roll), side = new THREE.Vector3().crossVectors(u, v).normalize();
    u.applyAxisAngle(v, tip);
    const rk = 1 + (r() - 0.5) * 0.35 * k, N = new THREE.Vector3().crossVectors(u, v).normalize();
    this.cuts.push({t0, u, v, N, side, R: this.R * rk, W: this.W * (1 + (r() - 0.5) * 0.3 * k), sweep: c.sl_sweep_ms * (1 + (r() - 0.5) * 0.3 * k),
      wob: r() * 6.283, seed: (o.seed + i * 7919) % 1000 + 1, hit: new Map(), last: 0, mesh: null});
    t0 += c.sl_gap_ms * (1 + (r() - 0.5) * 0.8 * vary);
  }
  this.end = 0; for (const q of this.cuts) this.end = Math.max(this.end, q.t0 + q.sweep + (this.speed > 0 ? this.range / this.speed * 1000 : 0) + this.life);
  const col = new THREE.Color(o.rgb[0] / 255, o.rgb[1] / 255, o.rgb[2] / 255);
  this.look = {col, core: new THREE.Color(1, 1, 1), shade: col.clone().multiplyScalar(c.sl_shade_pct / 100), pale: col.clone().lerp(new THREE.Color(1, 1, 1), 0.55),
    ink: col.clone().multiplyScalar(0.1).add(new THREE.Color(0.02, 0.025, 0.045)), coreW: c.sl_core_pct / 100, alpha: c.sl_alpha_pct / 100};
  this.scene = o.runner.o.scene;
  const PT = G.PATH3D, path = o.c && o.c.path;
  if (PT && PT.active(path)) this.paintInit(PT.cfg(path), o, c);
}
/* ---- painted ---- */
Slash.prototype.paintInit = function (P, o, c) {
  this.P = P; this.fr = o.runner.pathFrame(); this.speed = 0; this.pctx = o.ctx;
  const r = rng(o.seed ^ 0x51AB), vary = c.sl_vary_pct / 100, n = P.copies > 1 ? P.copies : c.sl_count, gap = P.copies > 1 ? P.gap_ms : c.sl_gap_ms;
  let t0 = c.sl_delay_ms + P.delay_ms; this.cuts = [];
  for (let i = 0; i < n; i++) {   // extra cuts of a flurry are never a tidy stack: each rolled and nudged by seed
    const j = i ? 0.25 * vary + P.spread_m : P.spread_m;
    this.cuts.push({t0, roll: i ? (r() - 0.5) * 1.4 * vary : 0, off: new THREE.Vector3((r() - 0.5) * 2 * j, (r() - 0.5) * 2 * j, (r() - 0.5) * 2 * j),
      W: this.W * (i ? 1 + (r() - 0.5) * 0.3 * vary : 1), R: this.W, wob: r() * 6.283, seed: (o.seed + i * 7919) % 1000 + 1, hit: new Map(), last: 0, evT: -1, mesh: null});
    t0 += gap * (i + 1 < n ? 1 + (r() - 0.5) * 0.8 * vary : 1);
  }
  this.paintCurve(o.ctx);
  const cv = this.cv, N = this.N = Math.max(24, Math.min(90, Math.round(cv.len * 14)));
  this.total = G.PATH3D.total(P, cv.dotFrac);
  this.times = [];
  for (let i = 0; i <= N; i++) this.times[i] = G.PATH3D.toReal(P, G.PATH3D.timeAt(P, i / N), cv.dotFrac);
  this.end = this.cuts[this.cuts.length - 1].t0 + this.total + P.hold_ms + this.life;
};
// the line now, and along it the way out of the blade at each sample (carried from the middle so it never flips over)
Slash.prototype.paintCurve = function (ctx) {
  const PT = G.PATH3D, fr = this.fr, follow = this.c.sl_follow && ctx;
  const me = follow && ctx.feet ? [ctx.feet.x, ctx.feet.y, ctx.feet.z] : fr.S;
  const tl = follow && ctx.target ? [ctx.target.centre.x, ctx.target.centre.y - 0.9, ctx.target.centre.z] : fr.T;
  const cv = this.cv = PT.build(this.P, fr, me, tl), M = 48, O = [], T = [], R = [], mid = M >> 1, c = new THREE.Vector3();
  for (let i = 0; i <= M; i++) { O.push(new THREE.Vector3().fromArray(cv.at(i / M))); T.push(new THREE.Vector3().fromArray(cv.tan(i / M))); c.addScaledVector(O[i], 1 / (M + 1)); }
  const flat = (v, t) => v.addScaledVector(t, -v.dot(t));
  const first = flat(O[mid].clone().sub(c), T[mid]);   // outward = away from the line's own middle
  if (first.lengthSq() < 0.0025) first.copy(flat(new THREE.Vector3(0, 1, 0), T[mid]));
  if (first.lengthSq() < 1e-6) first.set(1, 0, 0);
  R[mid] = first.normalize();
  // turned with the line, not just flattened onto it: a corner sharper than 90 degrees would flip the blade
  const turn = new THREE.Quaternion();
  const carry = (i, from) => { const v = flat(R[from].clone().applyQuaternion(turn.setFromUnitVectors(T[from], T[i])), T[i]); R[i] = v.lengthSq() < 1e-6 ? R[from].clone() : v.normalize(); };
  for (let i = mid + 1; i <= M; i++) carry(i, i - 1);
  for (let i = mid - 1; i >= 0; i--) carry(i, i + 1);
  this.tab = {T, R, M};
};
Slash.prototype.paintSample = function (q, s) {
  const {T, R, M} = this.tab, x = clamp(s, 0, 1) * M, i = Math.min(M - 1, Math.floor(x)), u = x - i;
  const t = T[i].clone().lerp(T[i + 1], u).normalize(), out = R[i].clone().lerp(R[i + 1], u).normalize();
  out.applyAxisAngle(t, this.P.roll_deg * Math.PI / 180 + q.roll);
  const O = new THREE.Vector3().fromArray(this.cv.at(clamp(s, 0, 1))).add(q.off), w = q.W * (0.4 + 0.6 * Math.sqrt(Math.max(0, Math.sin(Math.PI * clamp(s * 0.9 + 0.07, 0, 1)))));
  return {O, I: O.clone().addScaledVector(out, -w), G: O.clone().addScaledVector(out, -w * 1.25), R: out, N: new THREE.Vector3().crossVectors(t, out).normalize(), w};
};
Slash.prototype.paintTick = function (ctx, dt) {
  const PT = G.PATH3D, SX = G.SLASHFX3D, c = this.c, P = this.P, now = this.t, dot = this.cv.dotFrac, N = this.N;
  this.paintCurve(ctx);
  this.cuts.forEach((q, ci) => {
    const el = now - q.t0; if (el <= 0) return;
    const tau = PT.toLine(P, el, dot), head = PT.frac(P, tau), endT = q.t0 + this.total;
    const clock = now - Math.min(P.hold_ms, Math.max(0, now - endT));   // waiting at the end = the trail stops fading
    const renews = P.cks.filter(k => k.renew && tau >= k.t).map(k => ({s: k.s, gone: (now - q.t0 - PT.toReal(P, k.t, dot)) * 3}));
    if (renews.length > (q.renewed || 0)) { q.renewed = renews.length; q.hit.clear(); }   // a renewed cut can strike again
    const E = [];
    for (let i = 0; i <= N; i++) {
      const s = Math.min(head, i / N), at = q.t0 + (s < i / N ? Math.min(el, this.times[i]) : this.times[i]);
      let age = Math.max(0, clock - at);
      for (const k of renews) if (s < k.s) age += k.gone;   // the cut starts again from a renew checkpoint
      if (age <= this.life) E.push(Object.assign(this.paintSample(q, s), {t: now - age, age}));
      if (s >= head) break;
    }
    if (ci === 0) this.paintChecks(q, tau);
    if (dt > 0) this.hits(ctx, q, head, 0);
    const R = this.o.runner; if (!q.mesh) q.mesh = (R.swPool2 && R.swPool2.pop()) || new SX.SlashMesh(this.scene);
    q.mesh.setVisible(this.shown); q.mesh.begin(c.sl_glow, c.sl_depth_m, c.sl_line_pct / 100);
    if (E.length > 1) try { SX.build(c.sl_style, q.mesh, {E, now, cam: R._camQ || this.o.q, endT: el < this.total ? -1 : endT, lag: 0, trail: c.sl_lasts_ms, look: this.look, seed: q.seed, T: this.T}); }
    catch (err) { console.error('slashprop3d', c.sl_style, err); }
    q.mesh.end(); q.head = head; q.adv = 0; q.live = el < this.total;
  });
  return now < this.end + 40;
};
// checkpoints on the painted line: start an effect / an action, or leave a copy of this slash
Slash.prototype.paintChecks = function (q, tau) {
  const PT = G.PATH3D, R = this.o.runner, l = this.o.lane, P = this.P, i = this.inst, src = i.src || i.fx;
  for (const k of PT.fired(P, q.evT, tau)) {
    const key = 'sl|' + (l && l.cast) + '|' + (src.id || src.name) + '|' + (i.t0 || 0) + '|' + P.cks.indexOf(k), done = R.ckDone || (R.ckDone = new Set());
    if (!l || done.has(key)) continue; done.add(key);
    const at = new THREE.Vector3().fromArray(this.cv.at(k.s));
    if (k.leave) R.pathLeave(l, src, at);
    R.pathFire(l, k, at);
  }
  q.evT = Math.max(q.evT, tau);
};
// the sample at arc position s (0 start .. 1 end) of cut q, pushed off by the flight so far
Slash.prototype.sample = function (q, s, adv) {
  if (this.P) return this.paintSample(q, s);
  const arc = (this.c.sl_cut === 'spin' ? 360 : this.c.sl_arc_deg) * Math.PI / 180, a = (s - 0.5) * arc;
  const R = new THREE.Vector3().copy(q.u).multiplyScalar(Math.cos(a)).addScaledVector(q.v, Math.sin(a));
  const rad = q.R * (1 + 0.05 * Math.sin(a * 2.3 + q.wob)), G0 = this.C.clone().addScaledVector(this.F, adv).addScaledVector(q.side, 0.07 * q.R * (s - 0.5));
  const O = G0.clone().addScaledVector(R, rad), w = Math.min(rad * 0.9, q.W * (0.4 + 0.6 * Math.sqrt(Math.max(0, Math.sin(Math.PI * clamp(s * 0.9 + 0.07, 0, 1))))));
  return {O, I: O.clone().addScaledVector(R, -w), G: G0.addScaledVector(R, rad * 0.3), R, N: q.N, w};
};
Slash.prototype.tick = function (ctx, dt) {
  const SX = G.SLASHFX3D, c = this.c; this.t += dt * 1000; if (dt > 0) this.tickN++;
  if (this.P) return this.paintTick(ctx, dt);
  const now = this.t; if (c.sl_follow && !(this.speed > 0) && this.C0 && ctx && ctx.centre) { this.C.sub(this.off); this.off.copy(ctx.centre).sub(this.C0); this.C.add(this.off); }
  for (const q of this.cuts) {
    const el = now - q.t0; if (el <= 0) continue;
    const fly = this.speed > 0 ? Math.max(0, el - q.sweep * 0.6) : 0, adv = Math.min(this.range, fly * this.speed / 1000), flyEnd = this.speed > 0 ? q.sweep * 0.6 + this.range / this.speed * 1000 : 0;
    const head = ease(clamp(el / q.sweep, 0, 1)), N = Math.max(10, Math.min(90, Math.round((c.sl_cut === 'spin' ? 360 : c.sl_arc_deg) / 4)));
    const E = [];
    for (let i = 0; i <= N; i++) {
      const s = Math.min(head, i / N), at = q.t0 + inv(s) * q.sweep;
      let age = now - at;
      // a flying crescent keeps its whole shape until it has flown its range, then fades
      if (this.speed > 0) age = Math.min(age, c.sl_lasts_ms * 0.55 * (1 - s / Math.max(0.01, head))) + Math.max(0, el - Math.max(flyEnd, q.sweep));
      if (age <= this.life) E.push(Object.assign(this.sample(q, s, adv), {t: now - age, age}));
      if (s >= head) break;
    }
    if (dt > 0) this.hits(ctx, q, head, adv);
    const R = this.o.runner; if (!q.mesh) q.mesh = (R.swPool2 && R.swPool2.pop()) || new SX.SlashMesh(this.scene);   // meshes are shared with the weapon slashes
    q.mesh.setVisible(this.shown); q.mesh.begin(c.sl_glow, c.sl_depth_m, c.sl_line_pct / 100);
    if (E.length > 1) try { SX.build(c.sl_style, q.mesh, {E, now, cam: this.o.runner._camQ || this.o.q, endT: el < q.sweep ? -1 : q.t0 + q.sweep, lag: 0, trail: c.sl_lasts_ms, look: this.look, seed: q.seed, T: this.T}); }
    catch (err) { console.error('slashprop3d', c.sl_style, err); }
    q.mesh.end(); q.head = head; q.adv = adv; q.live = el < q.sweep || (this.speed > 0 && adv < this.range);
  }
  return now < this.end + 40;
};
/* hits: the band swept since the last tick (and, flying, wherever it now is) against each enemy's body, once per cut, or
   again every battle.rehit_ticks. A defended contact (dodge, parry, blink) is not used up */
const _a = new THREE.Vector3(), _ab = new THREE.Vector3(), _ap = new THREE.Vector3(), _e = new THREE.Vector3();
Slash.prototype.hits = function (ctx, q, head, adv) {
  const R = this.o.runner, b = this.fx.battle, from = q.last; q.last = head;
  if (!R || !ctx || !b || !b.deals_damage || !((b.armed == null ? 1 : +b.armed) >= 0.5)) return;
  if (head >= 1 && from >= 1 && !(this.speed > 0 && adv < this.range)) return;   // the sweep is over and nothing flies
  const every = Math.max(0, +b.rehit_ticks || 0), gm = this.inst.ab_g || 1, lo = this.speed > 0 ? 0 : from, n = Math.max(1, Math.ceil((head - lo) * (this.P ? Math.max(24, this.cv.len * 5) : 24)));
  for (const e of ctx.enemies || []) {
    if (!e || !e.centre) continue; const l = q.hit.get(e.ref); if (l != null && (!every || this.tickN - l < every)) continue;
    let hit = false;
    for (let i = 0; i <= n && !hit; i++) {
      const p = this.sample(q, lo + (head - lo) * i / n, adv); _a.copy(p.O).addScaledVector(p.R, -Math.max(p.w, q.R * 0.55)); _ab.copy(p.O).sub(_a);
      for (const dy of [-0.55, 0, 0.55]) { _e.copy(e.centre).y += dy; const u = clamp(_ap.copy(_e).sub(_a).dot(_ab) / Math.max(1e-6, _ab.lengthSq()), 0, 1);
        if (_ap.copy(_a).addScaledVector(_ab, u).distanceTo(_e) <= (e.r || 0.45) + 0.1) { hit = true; break; } }
    }
    if (!hit) continue;
    const X = this.o.X || {x: 1, z: 0}, d = new THREE.Vector3().copy(e.centre).sub(ctx.centre || this.C).setY(0);
    if (d.lengthSq() < 1e-6) d.copy(this.F); d.normalize();
    R.curEnemy = e; R.defended = 0; R.landed = 0; R._ebDir = d;
    try { R.host.onHit(this.inst, (+b.damage || 0) * gm, d.x * X.x + d.z * X.z, 0, (+b.knockback || 0) * gm); } catch (err) { console.error('slashprop3d hit', err); }
    R._ebDir = null; R.curEnemy = null; if (R.defended > 0 && !R.landed) continue;
    q.hit.set(e.ref, this.tickN);
  }
};
Slash.prototype.setVisible = function (v) { this.shown = v; this.cuts.forEach(q => { if (q.mesh) q.mesh.setVisible(v); }); };
Slash.prototype.dispose = function () { const R = this.o.runner, P = R.swPool2 || (R.swPool2 = []); this.cuts.forEach(q => { if (!q.mesh) return; q.mesh.clear(); q.mesh.setVisible(false); P.push(q.mesh); q.mesh = null; }); };
// what enemies can react to (dodge / parry / incoming FX) and what strikes scenery: the leading edge of every live cut
Slash.prototype.worldFx = function () {
  const out = [], b = this.fx.battle || {}, dmg = b.deals_damage ? Math.max(0, +b.damage || 0) : 0;
  for (const q of this.cuts) { if (!q.live) continue; const flying = this.speed > 0;
    out.push({inst: this.inst, prim: 'beam', moving: true, T: this.sample(q, flying ? 0.2 : Math.max(0, q.head - 0.4), q.adv).O, H: this.sample(q, flying ? 0.8 : q.head, q.adv).O, r: q.W * 0.3, dmg, rEnd: 0}); }
  return out;
};

// how long a slash with these settings can live (ms), for FX Studio 3D's preview tail
function lengthMs(c) {
  const o = norm(c); if (o.sl_style === 'off' || !G.SLASHFX3D) return 0;
  if (G.PATH3D && c && G.PATH3D.active(c.path)) { const P = G.PATH3D.cfg(c.path), n = P.copies > 1 ? P.copies : o.sl_count;
    return o.sl_delay_ms + P.delay_ms + P.ms + P.pts.reduce((a, q) => a + q.wait_ms, 0) + P.hold_ms + (n - 1) * (P.copies > 1 ? P.gap_ms : o.sl_gap_ms) * 1.5 + lifeOf(o, G.SLASHFX3D.traits(o.sl_style, o.sl_traits)) + 100; }
  return o.sl_delay_ms + (o.sl_count - 1) * o.sl_gap_ms * 2.5 + o.sl_sweep_ms * 1.5 + (o.sl_travel_m_s > 0 ? o.sl_range_m / o.sl_travel_m_s * 1000 : 0) + lifeOf(o, G.SLASHFX3D.traits(o.sl_style, o.sl_traits)) + 100;
}

/* ---------------------------------------------------------------- the library: every style, ready to add */
const fxOf = (name, color, sl, battle, more) => Object.assign({prim: 'sprite', name, tag: 'slash', anchor: 'figure', offset: [0, 0], start_frame: 2, end_frame: 3, life_ticks: 40, motion: {kind: 'static'}, blend: 'normal',
  color: {mode: 'solid', c1: color}, params: {shape: 'orb', radius: 2, hot: false, fade: true},
  battle: Object.assign({deals_damage: true, damage: 6, pierce: true, rehit_ticks: 0, knockback: 6, blockable: true, deflectable: false, armed: 1}, battle), fx3d: sl}, more);
const WHAT = {band: ['#8fd8ff', 'a clean crescent'], layered: ['#7fd0ff', 'three sheets peeling apart, sparks off the tip'], strands: ['#ffffff', 'a bundle of thin cuts'],
  smear: ['#ff4d6d', 'an anime smear frame, needle ends'], ring: ['#ffd24d', 'a spin that closes into a ring and flies outward'], fan: ['#b98cff', 'the whole swept area flashes'],
  angular: ['#4dffb0', 'sharp chords re-cut as it goes'], streak: ['#ffffff', 'the cut shoots on past the swing'], wake: ['#9fb8ff', 'manga motion lines spreading'],
  curl: ['#ff9a3d', 'a whip crescent rolling into a spiral'], stepped: ['#ff5d5d', 'held drawings on threes'], prism: ['#4fe3ff', 'cyan and gold shards'],
  azure: ['#3d6bff', 'a blue plume with gold edges'], sakura: ['#dfe6ff', 'ice crystals and crimson petals'], neon: ['#ff4df0', 'neon data laser'],
  eclipse: ['#8a4dff', 'a black blade with a burning rim'], starfall: ['#bfe4ff', 'a white arc scattering stars'], helix: ['#4fd8ff', 'two ribbons twisting round the cut']};
const EXTRA = {ring: {sl_cut: 'spin'}, strands: {sl_count: 2, sl_glow: true}, wake: {sl_count: 2, sl_glow: true}, angular: {sl_count: 2, sl_width_m: 0.9}, fan: {sl_alpha_pct: 100, sl_width_m: 1.2, sl_glow: true}, streak: {sl_count: 2, sl_glow: true}, band: {sl_glow: true}, layered: {sl_glow: true}, azure: {sl_width_m: 0.9}, sakura: {sl_width_m: 0.8, sl_alpha_pct: 70, sl_traits: {sakura: {glow_pct: 40}}}, stepped: {sl_width_m: 1}, curl: {sl_width_m: 1}, smear: {sl_width_m: 0.95},
  starfall: {sl_traits: {starfall: {glow_pct: 45, size_pct: 115}}}};
const nameOf = k => ((G.SLASHFX3D && G.SLASHFX3D.NAMES[k]) || k).replace(/ \(.*$/, '');
function presets() {
  const one = (k, label, desc, color, sl, battle) => ({name: label, group: 'Slash FX 3D', desc, effects: [fxOf(label, color, Object.assign({sl_style: k}, EXTRA[k], sl), battle)]});
  const list = styles().map(k => one(k, nameOf(k) + ' slash', 'A free-standing sword slash, no weapon needed: ' + (WHAT[k] || ['#ffffff', nameOf(k)])[1], (WHAT[k] || ['#ffffff'])[0], {}));
  list.push(one('prism', 'Prism flurry', 'Five uneven cuts crossing at new angles, cyan and gold', '#4fe3ff', {sl_count: 5, sl_gap_ms: 80, sl_sweep_ms: 100, sl_radius_m: 1.5}, {damage: 3, knockback: 2}));
  list.push(one('sakura', 'Sakura flurry', 'Four uneven ice and petal cuts', '#dfe6ff', {sl_count: 4, sl_gap_ms: 110, sl_sweep_ms: 120}, {damage: 4, knockback: 3}));
  list.push(one('eclipse', 'Eclipse wave', 'A black crescent that flies forward and cuts what it passes', '#8a4dff', {sl_travel_m_s: 16, sl_range_m: 12, sl_arc_deg: 130, sl_radius_m: 1.7}, {damage: 12, knockback: 8}));
  list.push(one('neon', 'Neon wave', 'A rising neon laser crescent that flies forward', '#ff4df0', {sl_cut: 'diag_up', sl_travel_m_s: 20, sl_range_m: 14, sl_arc_deg: 120}, {damage: 10, knockback: 7}));
  return list;
}
G.SLASHPROP3D = {DEF, RANGE, CUTS, norm, isSlash, lengthMs, presets, Slash};
})(window);

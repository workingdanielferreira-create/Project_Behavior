'use strict';
/* Standard actions (Mr D 2026-12-30: heavy, projectile, grab, special mode on every character). One list shared by the game
   (realkits.js), FX Studio 3D and Rig Forge 3D. A character without its own version BORROWS one: the source action's timing,
   settings (no conditions / cooldown / special movement) and effects. FX Studio 3D writes the borrowed actions on Save,
   Rig Forge 3D when the clip is created; the game borrows them at load, so they work before anything is saved.
   name@M = the version played while the special mode is on. */
(function (G) {
  // name: [sources (first one the file has; null = none), clip it plays without its own, length x, damage %]
  const A = {
    attack_heavy: [['attack_normal'], 'attack_normal', 1.3, 160],
    attack_heavy_2: [['attack_normal_2', 'attack_normal2', 'attack_normal'], 'attack_heavy', 1.3, 160],
    attack_heavy_3: [['attack_normal_3', 'attack_normal3', 'attack_normal'], 'attack_heavy', 1.3, 180],
    attack_heavy_launcher: [['attack_normal'], 'attack_heavy', 1.3, 140],
    attack_heavy_sweep: [['attack_normal_2', 'attack_normal2', 'attack_normal'], 'attack_heavy', 1.3, 150],
    attack_heavy_finisher: [['attack_normal_3', 'attack_normal3', 'attack_normal'], 'attack_heavy', 1.45, 220],
    attack_heavy_hold: [['attack_heavy', 'attack_normal'], 'attack_heavy', 1.2, 180],
    attack_heavy_hold_air: [['attack_heavy', 'attack_normal'], 'attack_heavy_hold', 1.2, 180],
    attack_air_heavy: [['attack_air_normal', 'attack_normal'], 'attack_heavy', 1.25, 160],
    attack_air_heavy_2: [['attack_air_normal_2', 'attack_air_normal', 'attack_normal'], 'attack_air_heavy', 1.25, 170],
    attack_dash_heavy: [['attack_dash_normal', 'attack_normal'], 'attack_heavy', 1.25, 170],
    attack_projectile: [['attack_normal'], 'attack_normal', 1, 100],
    attack_projectile_hold: [['attack_projectile', 'attack_normal'], 'attack_projectile', 1.2, 100],
    attack_air_projectile: [['attack_projectile', 'attack_normal'], 'attack_projectile', 1, 100],
    grab: [['attack_normal'], 'attack_normal', 1.2, 100],
    mode_on: [null, 'transform', 1, 100],
    mode_off: [null, 'idle', 1, 100]
  };
  const NO_FX = /^(attack_(air_)?projectile(_hold)?|grab|mode_on|mode_off)$/;   // built-in shot / hit: the source's effects stay out
  const MODE_OF = ['attack_special', 'attack_special_2', 'ultimate', 'attack_projectile'];
  const NAMES = Object.keys(A).concat(MODE_OF.map(a => a + '@M'));
  const FB = {}; Object.keys(A).forEach(n => { FB[n] = A[n][1]; }); MODE_OF.forEach(a => { FB[a + '@M'] = a; });
  const KEEP_OUT = ['conditions', 'logic', 'cooldown_ms', 'label', 'by_weapon', 'hop', 'track3d', 'stance3d', 'starline3d', 'hold3d', 'description', 'icon'];
  const MODE_OUT = ['conditions', 'logic', 'label', 'description', 'icon'];
  const clone = o => JSON.parse(JSON.stringify(o));
  const is = n => Object.prototype.hasOwnProperty.call(FB, n);
  const effOf = (F, n) => (Array.isArray(F.effects) ? F.effects : []).filter(e => e.action === n);
  // every frame number inside (start_frame, keys[].frame, any *_frame), as Rig Forge 3D rescaleFxFrames; -1 and impact_frame stay
  const scale = (o, k, N) => { if (k === 1 || !o || typeof o !== 'object') return; Object.keys(o).forEach(f => { const v = o[f];
    if (typeof v === 'number' && /(^|_)frame$/.test(f) && f !== 'impact_frame' && v >= 0) o[f] = Math.max(0, Math.min(N - 1, Math.round(v * k))); else if (v && typeof v === 'object') scale(v, k, N); }); };
  // add one missing standard action to the kit F (in place). true = added. One that has only timing (its own clip, no
  // settings or effects) keeps that timing and borrows the rest, its frame numbers scaled to it.
  function add(F, n) {
    if (!F || !is(n)) return false; const T = F.timing || (F.timing = {}), had = T[n];
    if (had && ((F.action_settings || {})[n] || effOf(F, n).length || /^mode_/.test(n))) return false;
    const mode = /@M$/.test(n), d = mode ? [[n.slice(0, -2)], n.slice(0, -2), 1, 125] : A[n];
    const src = d[0] && d[0].find(s => s in T && s !== n);
    if (d[0] && !src) return false;
    let t = had || (src ? clone(T[src]) : {frames: 18, frame_ms: 16.667});
    if (!had && d[2] !== 1) t.frame_ms = Math.round((t.frame_ms || 16) * d[2] * 1000) / 1000;
    T[n] = t; const k = had && src && T[src].frames ? (t.frames || 1) / T[src].frames : 1;
    const AS = F.action_settings || (F.action_settings = {}), s = src && AS[src] ? clone(AS[src]) : {};
    (mode ? MODE_OUT : KEEP_OUT).forEach(x => delete s[x]);   // a mode version keeps the move's mechanics
    scale(s, k, t.frames || 1);
    if (NO_FX.test(n)) delete s.swing3d;
    s.borrowed = src || '';
    if (d[3] !== 100) s.dmg_pct = mode ? Math.round((+s.dmg_pct > 0 ? +s.dmg_pct : 100) * d[3] / 100) : d[3];
    if (/^attack_(air_)?projectile$/.test(n)) s.cooldown_ms = 900;
    if (/_hold(_air)?$/.test(n)) s.hold3d = {mode: 'charge', charge_dmg_pct: 100, max_charge_ms: 1200, charge_frame: Math.floor((t.frames || 1) * .35)};
    AS[n] = s;
    if (src && !NO_FX.test(n) && Array.isArray(F.effects)) F.effects.filter(e => e.action === src).forEach(e => {
      const c = clone(e); c.action = n; if (c.id != null) c.id = c.id + '~' + n; scale(c, k, t.frames || 1); F.effects.push(c); });
    return true;
  }
  // every missing one; returns the names added
  function fill(F) { return NAMES.filter(n => add(F, n)); }
  // the action's frame count becomes N, its length in ms stays; effect / swing / charge frames follow
  function retime(F, n, N) { const t = F.timing[n], k = N / (t.frames || 1); if (k === 1) return;
    scale((F.action_settings || {})[n], k, N);
    effOf(F, n).forEach(e => scale(e, k, N)); F.timing[n] = {frames: N, frame_ms: Math.round((t.frames || 1) * (t.frame_ms || 16) / N * 1000) / 1000}; }
  G.STDACTS = {NAMES, FB, is, add, fill, retime};
})(typeof window !== 'undefined' ? window : globalThis);

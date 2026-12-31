'use strict';
/* Drawn paths (Mr D 2026-12-31): a line drawn by hand in FX Studio 3D that an effect and / or the body travels.
   Shared by the game and the studio (one pure function of time, so the preview and the fight match).
   Saved data: effects[i].fx3d.path (that effect) and action_settings[a].move3d.draw with move3d.path 'drawn' (the body).
     {on, pts: [{p: [forward, up, side] m, a: 'me' | 'target' | 'spot', c: corner}], ms (travel time), delay_ms,
      ease 'linear' | 'in' | 'out' | 'inout', str (0..100, how strong the ease is) = the LAST section,
      cks: [{s (0..1 along the line), t (ms), ease, str (the section that ENDS here), fx (effect id to start),
             act (action to start), renew (this effect starts again here), leave (a copy stays here)}],
      face, end 'vanish' | 'stay', spread_m, hold_ms (stays at the end), roll_deg (turns a painted slash's blade round the line), copies (1 = just itself), gap_ms (between copies)}
   A point may also have snap (the stretch arriving at it takes no time) and wait_ms (stops there). ms is then the pace
   of the line without them: atT() plays them, total() is the real start-to-end time.
   Each point sticks to me (the fighter as it moves), the target (as it moves) or the spot (where the fighter stood when
   it began). forward = toward the target at that moment, side = the fighter's right, up = over the feet.
   Curve: centripetal Catmull-Rom through every point (no loops or cusps with uneven spacing); a corner point splits it,
   so the line turns sharply there. Time -> distance along the line (an arc length table), so "linear" is a steady speed
   however the points are spaced. */
(function (G) {
const EASES = ['linear', 'in', 'out', 'inout'], ANCH = ['me', 'target', 'spot'], SUB = 64, MIN_CK_MS = 16, MIN_CK_S = 0.01;
const num = (v, d) => { v = +v; return v === v && isFinite(v) ? v : d; };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const ease1 = (k, u) => k === 'in' ? u * u * u : k === 'out' ? 1 - Math.pow(1 - u, 3) : k === 'inout' ? u * u * (3 - 2 * u) : u;
// strength mixes the eased curve with a straight one; it never runs backward
const eased = (k, str, u) => { const s = clamp(num(str, 100), 0, 100) / 100; return u + (ease1(k, u) - u) * s; };

function cfg(p) {
  p = p || {};
  const pts = (Array.isArray(p.pts) ? p.pts : []).filter(q => q && Array.isArray(q.p))
    .map(q => ({p: [num(q.p[0], 0), num(q.p[1], 0), num(q.p[2], 0)], a: ANCH.indexOf(q.a) >= 0 ? q.a : 'me', c: !!q.c, snap: !!q.snap, wait_ms: clamp(num(q.wait_ms, 0), 0, 60000)}));
  const ms = Math.max(MIN_CK_MS, num(p.ms, 800));
  let ls = 0, lt = 0;
  const cks = (Array.isArray(p.cks) ? p.cks : []).filter(Boolean).slice().sort((a, b) => num(a.s, 0) - num(b.s, 0)).map(k => {
    ls = clamp(Math.max(num(k.s, 0), ls), 0, 1); lt = clamp(Math.max(num(k.t, 0), lt), 0, ms);
    return {s: ls, t: lt, ease: EASES.indexOf(k.ease) >= 0 ? k.ease : 'linear', str: clamp(num(k.str, 100), 0, 100), fx: k.fx || '', act: k.act || '', renew: !!k.renew, leave: !!k.leave};
  });
  return {on: p.on !== false, pts, ms, delay_ms: Math.max(0, num(p.delay_ms, 0)), ease: EASES.indexOf(p.ease) >= 0 ? p.ease : 'linear',
    str: clamp(num(p.str, 100), 0, 100), cks, face: p.face !== false, end: p.end === 'stay' ? 'stay' : 'vanish', spread_m: Math.max(0, num(p.spread_m, 0)),
    hold_ms: clamp(num(p.hold_ms, 0), 0, 60000), roll_deg: num(p.roll_deg, 0), copies: clamp(Math.round(num(p.copies, 1)), 1, 24), gap_ms: clamp(num(p.gap_ms, 100), 16, 10000)};
}
const active = p => !!(p && p.on !== false && Array.isArray(p.pts) && p.pts.length >= 2);
const endMs = c => c.delay_ms + c.ms;

/* ---- time <-> distance ---- */
function keys(c) { return [{s: 0, t: 0}].concat(c.cks, [{s: 1, t: c.ms, ease: c.ease, str: c.str}]); }
// fraction of the line (0..1) reached at t ms after the path started
function frac(c, t) {
  if (!(t > 0)) return 0;
  if (t >= c.ms) return 1;
  const K = keys(c);
  for (let i = 1; i < K.length; i++) {
    const a = K[i - 1], b = K[i];
    if (t <= b.t) return b.t - a.t < 1e-6 ? b.s : a.s + (b.s - a.s) * eased(b.ease, b.str, (t - a.t) / (b.t - a.t));
  }
  return 1;
}
// the first time the line's fraction s is reached (frac never goes back, so bisect)
function timeAt(c, s) {
  if (s <= 0) return 0;
  if (s >= 1) return c.ms;
  let lo = 0, hi = c.ms;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (frac(c, m) < s) lo = m; else hi = m; }
  return hi;
}

/* ---- snaps and waits: the clock the line is played on ----
   dot = each point's place on the line (curve().dotFrac). A snapped stretch is skipped, a wait stops the line. */
const plain = c => !c.pts.some(q => q.snap || q.wait_ms);
// [{a, b (line time, ms), snap} | {a, wait}] in order
function spans(c, dot) {
  const out = []; let a = 0;
  c.pts.forEach((q, i) => {
    if (i) { const b = Math.max(a, timeAt(c, dot[i])); out.push({a, b, snap: q.snap}); a = b; }
    if (q.wait_ms) out.push({a, b: a, wait: q.wait_ms});
  });
  return out;
}
// line time reached after t real ms
function toLine(c, t, dot) {
  if (plain(c) || !dot || !(t > 0)) return t;   // still in the start delay
  let real = 0;
  for (const x of spans(c, dot)) {
    if (x.wait) { if (t <= real + x.wait && t >= real) return x.a; real += x.wait; }
    else if (!x.snap) { if (t <= real + x.b - x.a) return x.a + (t - real); real += x.b - x.a; }
  }
  return c.ms + Math.max(0, t - real);
}
// real time at which line time m is reached
function toReal(c, m, dot) {
  if (plain(c) || !dot) return m;
  let real = 0;
  for (const x of spans(c, dot)) {
    if (x.wait) { if (x.a >= m) continue; real += x.wait; }
    else if (x.b >= m) return real + (x.snap ? 0 : Math.max(0, m - x.a));
    else if (!x.snap) real += x.b - x.a;
  }
  return real;
}
// real start-to-end time of the line (waits counted, snaps not)
function total(c, dot) {
  if (plain(c) || !dot) return c.ms;
  return spans(c, dot).reduce((n, x) => n + (x.wait || (x.snap ? 0 : x.b - x.a)), 0);
}
const atT = (c, t, dot) => frac(c, toLine(c, t, dot));
// make the whole start-to-end time v ms: the waits stay, the moving stretches stretch or squeeze
function setTotal(c, v, dot) {
  const wait = c.pts.reduce((n, q) => n + q.wait_ms, 0), moving = total(c, dot) - wait;
  if (moving > 0) setMs(c, c.ms * Math.max(MIN_CK_MS, num(v, c.ms) - wait) / moving);
}

/* ---- the curve ---- */
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const lerp3 = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
// one centripetal Catmull-Rom segment p1 -> p2 (Barry-Goldman), u 0..1
function catmull(p0, p1, p2, p3, u) {
  const k = (a, b) => Math.max(1e-4, Math.sqrt(dist3(a, b)));
  const t1 = k(p0, p1), t2 = t1 + k(p1, p2), t3 = t2 + k(p2, p3), t = t1 + (t2 - t1) * u;
  const A1 = lerp3(p0, p1, t / t1), A2 = lerp3(p1, p2, (t - t1) / (t2 - t1)), A3 = lerp3(p2, p3, (t - t2) / (t3 - t2));
  const B1 = lerp3(A1, A2, t / t2), B2 = lerp3(A2, A3, (t - t1) / (t3 - t1));
  return lerp3(B1, B2, (t - t1) / (t2 - t1));
}
// q mirrored across the plane halfway along a -> b
function mirror(q, a, b) {
  const n = sub3(b, a), l = Math.hypot(n[0], n[1], n[2]) || 1, m = lerp3(a, b, 0.5), k = 2 * ((q[0] - m[0]) * n[0] + (q[1] - m[1]) * n[1] + (q[2] - m[2]) * n[2]) / (l * l);
  return [q[0] - n[0] * k, q[1] - n[1] * k, q[2] - n[2] * k];
}
// P = world points [[x,y,z]], corner = bool per point -> {len, at(frac) -> [x,y,z], tan(frac) -> unit, dotFrac: [per point]}
function curve(P, corner) {
  const pts = P.length ? [P[0].slice()] : [], cum = [0], dot = [0];
  let len = 0;
  for (let i = 0; i + 1 < P.length; i++) {
    const p1 = P[i], p2 = P[i + 1];
    // ends and corners: a one-sided tangent from the far neighbour mirrored across the segment's middle, so an arc stays an
    // arc up to its ends (a lone segment stays straight)
    const open0 = i === 0 || corner[i], open1 = i + 2 >= P.length || corner[i + 1];
    const p0 = !open0 ? P[i - 1] : !open1 ? mirror(P[i + 2], p1, p2) : sub3(p1.map(v => v * 2), p2);
    const p3 = !open1 ? P[i + 2] : !open0 ? mirror(P[i - 1], p1, p2) : sub3(p2.map(v => v * 2), p1);
    const same = dist3(p1, p2) < 1e-6;
    for (let k = 1; k <= SUB; k++) {
      const q = same ? p2.slice() : catmull(p0, p1, p2, p3, k / SUB);
      len += dist3(pts[pts.length - 1], q); pts.push(q); cum.push(len);
    }
    dot.push(len);
  }
  function seg(f) {
    const d = clamp(f, 0, 1) * len;
    let lo = 0, hi = pts.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= d) lo = m; else hi = m; }
    return [lo, hi, cum[hi] - cum[lo] > 1e-9 ? (d - cum[lo]) / (cum[hi] - cum[lo]) : 0];
  }
  return {len, pts, cum, dotFrac: dot.map(d => len > 0 ? d / len : 0),
    at(f) { if (pts.length < 2) return (pts[0] || [0, 0, 0]).slice(); const s = seg(f); return lerp3(pts[s[0]], pts[s[1]], clamp(s[2], 0, 1)); },
    tan(f) {
      if (pts.length < 2 || !(len > 0)) return [1, 0, 0];
      let [lo, hi] = seg(f);
      while (hi < pts.length - 1 && cum[hi] - cum[lo] < 1e-6) hi++;
      while (lo > 0 && cum[hi] - cum[lo] < 1e-6) lo--;
      const d = sub3(pts[hi], pts[lo]), l = Math.hypot(d[0], d[1], d[2]) || 1;
      return [d[0] / l, d[1] / l, d[2] / l];
    }};
}
// the nearest spot of a curve to a screen or world test: fn([x,y,z]) -> distance. -> {s, d}
function nearest(cv, fn) {
  let best = 0, bd = Infinity;
  for (let i = 0; i < cv.pts.length; i++) { const d = fn(cv.pts[i]); if (d < bd) { bd = d; best = cv.len > 0 ? cv.cum[i] / cv.len : 0; } }
  return {s: best, d: bd};
}

/* ---- where the points are in the world ----
   f = {S: fighter feet when the path began, T: target feet then, me: fighter feet now, tl: target feet now,
        F: [x, z] level forward (locked), side +1} */
function frame(S, T, facing) {
  let fx = T ? T.x - S.x : 0, fz = T ? T.z - S.z : 0, l = Math.hypot(fx, fz);
  if (l < 1e-4) { fx = facing ? facing.x : 1; fz = facing ? facing.z : 0; l = Math.hypot(fx, fz) || 1; }
  const F = [fx / l, fz / l];
  const t = T ? [T.x, T.y, T.z] : [S.x + F[0] * 3, S.y, S.z + F[1] * 3];
  return {S: [S.x, S.y, S.z], T: t, F};
}
// base = the anchor's live feet; [forward, up, side] added along the locked frame (side = the right hand: F x up)
function world(q, f, me, tl) {
  const b = q.a === 'spot' ? f.S : q.a === 'target' ? (tl || f.T) : (me || f.S), F = f.F;
  return [b[0] + F[0] * q.p[0] - F[1] * q.p[2], b[1] + q.p[1], b[2] + F[1] * q.p[0] + F[0] * q.p[2]];
}
function local(w, a, f, me, tl) {   // the inverse: a world spot -> [forward, up, side] from anchor a
  const b = a === 'spot' ? f.S : a === 'target' ? (tl || f.T) : (me || f.S), F = f.F, dx = w[0] - b[0], dz = w[2] - b[2];
  const r = v => Math.round(v * 1000) / 1000;
  return [r(dx * F[0] + dz * F[1]), r(w[1] - b[1]), r(-dx * F[1] + dz * F[0])];
}
function build(c, f, me, tl) { return curve(c.pts.map(q => world(q, f, me, tl)), c.pts.map(q => q.c)); }

/* ---- editing (FX Studio 3D) ---- */
// a new checkpoint at fraction s, timed where the line already is then, so adding one does not change the motion's times
function addCk(c, s) {
  s = clamp(s, MIN_CK_S, 1 - MIN_CK_S);
  if (c.cks.some(k => Math.abs(k.s - s) < MIN_CK_S)) return -1;
  const t = timeAt(c, s);
  let i = 0; while (i < c.cks.length && c.cks[i].s < s) i++;
  const nx = i < c.cks.length ? c.cks[i] : c;
  c.cks.splice(i, 0, {s, t: Math.round(t), ease: nx.ease, str: nx.str, fx: '', act: ''});
  return i;
}
function moveCk(c, i, s) {   // drag along the line: its time stays, so the speed either side changes (the line does not)
  const lo = i > 0 ? c.cks[i - 1].s + MIN_CK_S : MIN_CK_S, hi = i + 1 < c.cks.length ? c.cks[i + 1].s - MIN_CK_S : 1 - MIN_CK_S;
  c.cks[i].s = clamp(s, lo, Math.max(lo, hi));
}
function timeCk(c, i, t) {
  const lo = i > 0 ? c.cks[i - 1].t + MIN_CK_MS : MIN_CK_MS, hi = i + 1 < c.cks.length ? c.cks[i + 1].t - MIN_CK_MS : c.ms - MIN_CK_MS;
  c.cks[i].t = Math.round(clamp(t, lo, Math.max(lo, hi)));
}
function setMs(c, ms) { ms = Math.max(MIN_CK_MS * (c.cks.length + 1), num(ms, c.ms)); const k = ms / c.ms; c.cks.forEach(q => { q.t = Math.round(q.t * k); }); c.ms = ms; }
// checkpoints whose time falls in (from, to] (ms after the path started) and start something
function fired(c, from, to) { return c.cks.filter(k => (k.fx || k.act || k.renew || k.leave) && k.t > from && k.t <= to); }
// times of the 10 ms strokes, ending with the path's own end
function ticks(c, step) { const out = []; step = step || 10; for (let t = 0; t < c.ms; t += step) out.push(t); out.push(c.ms); return out; }

G.PATH3D = {EASES, ANCH, cfg, active, endMs, frac, toLine, toReal, total, atT, setTotal, timeAt, eased, curve, nearest, frame, world, local, build, addCk, moveCk, timeCk, setMs, fired, ticks};
if (typeof module !== 'undefined' && module.exports) module.exports = G.PATH3D;
})(typeof window !== 'undefined' ? window : globalThis);

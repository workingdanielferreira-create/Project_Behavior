'use strict';
/* Anime swing slash styles (Mr D 2026-12-30: "I want slash fx like this and others like this type of style. This is the
   type of style I enjoy the most. please create these and 3 others unique ones in this style to the weapon swing slash
   fx"). Added to slashfx3d.js through G.SLASHFX3D.add, so they show in the same "Slash style" list, keep the same
   samples / hitbox / copies, and draw in the game and FX Studio 3D alike.
     prism      his main reference: a white-gold cutting edge, a glassy teal body with hard facets, gold companion arcs,
                glass shards and four-point sparkles
     azure      blue-violet plume: a white spine that throws curved feather barbs back off itself, ending ultramarine
     sakura     white ice: a white-violet crescent, thin glass membrane, pink outer rim, crimson ribbons, petals, glints
     neon       data laser: parallel neon rails, a dot sheet between them, overshoot needles, glitch blocks, tip star
   New ones:
     eclipse    a black void crescent in a burning corona; it splits and falls into its own middle, then a ring flash
     starfall   stars dropped along the arc, linked one after another, then flaring in sequence
     helix      a teal and a gold ribbon twisting round the arc, unwinding outward
   All are flat: no cel steps, no ink, no slab depth (swing3d.depth_m is not used). Light is drawn as geometry (there is
   no bloom pass), with premultiplied blending so one mesh holds both solid colour (reads on a bright floor) and added
   light (halos). Times are multiples of the slash's "Lasts" (170 ms = the designed timing).
   Colours (trait pal): style = its own reference colours (default); mine = the same shape tinted to the slash Colour. */
(function (G) {
const SX = G.SLASHFX3D, THREE = G.THREE;
if (!SX || !SX.add) return;
const V3 = () => new THREE.Vector3();
const C = h => new THREE.Color(((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255);
const cl = (v, a, b) => v < a ? a : v > b ? b : v, c01 = v => cl(v, 0, 1);
const sm = (a, b, x) => { const u = c01((x - a) / (b - a)); return u * u * (3 - 2 * u); };
const hash = (i, s) => { const x = Math.sin(i * 12.9898 + s * 78.233) * 43758.5453; return x - Math.floor(x); };
const mix = (a, b, k) => a.clone().lerp(b, k);
const WHITE = C(0xffffff);

const rng = (k, l, min, max, step, d, h) => ({k, l, t: 'rng', min, max, step, d, h});
const PAL = {k: 'pal', l: 'Colours', t: 'sel', d: 'style', o: [['style', 'the style\'s own'], ['mine', 'the slash Colour']],
  h: 'the style\'s own = its reference colours (the Colour field is not used); the slash Colour = the same shape tinted to the Colour field (empty = the character\'s accent)'};
const COMMON = [PAL,
  rng('size_pct', 'Width (%)', 20, 400, 5, 135, 'Scales the whole shape across the blade'),
  rng('glow_pct', 'Halo (%)', 0, 300, 5, 100, 'The soft light round the slash (0 = none)'),
  rng('debris_pct', 'Debris (%)', 0, 300, 5, 100, 'Shards, petals, sparks, stars ... (0 = none)'),
  rng('debris_life_pct', 'Debris lasts (%)', 20, 300, 5, 100)];

/* the style's colours, or the same roles rebuilt from the slash colour */
function palette(S, own) {
  if (S.T.pal !== 'mine') return own;
  const c = S.look.col, hsl = {}; c.getHSL(hsl);
  const hue = d => new THREE.Color().setHSL((hsl.h + d + 1) % 1, Math.max(0.6, hsl.s), cl(hsl.l, 0.45, 0.7));
  const o = {};
  for (const k in own) o[k] = own[k];
  const role = {hot: mix(c, WHITE, 0.86), body: c.clone(), deep: c.clone().multiplyScalar(0.5), glass: mix(c, WHITE, 0.55), halo: c.clone(), acc: hue(0.11), acc2: hue(-0.11)};
  for (const k in role) if (own[k] && !(own.keep && own.keep.indexOf(k) >= 0)) o[k] = role[k];
  return o;
}

/* ---------------------------------------------------------------- the arc */
/* a stroke as a curve: e(entry) helpers. P(e, f) = f band widths inward from the cutting edge (negative = outside),
   lifted n widths off the swing plane. */
function arc(S, lifeX) {
  const E = S.E, n = E.length, k = S.trail / 170, sz = S.T.size_pct / 100;
  const newest = n ? E[n - 1].age : 0;
  const list = [];
  for (let i = n - 1; i >= 0; i--) {
    const e = E[i], age = e.age - S.lag; if (age < 0) continue; if (age >= S.trail * lifeX) break;
    list.push({e, age, u: age / S.trail, head: e.age - newest, i});   // newest first
  }
  const P = (e, f, lift, o) => (o || V3()).copy(e.O).addScaledVector(e.R, -e.w * sz * f).addScaledVector(e.N, lift ? e.w * sz * lift : 0);
  return {list, P, k, sz, W: e => e.w * sz};
}
// needle at the blade end, needle at the tail
const tip = (head, u, end) => (0.12 + 0.88 * sm(0, 45, head)) * Math.pow(c01(1 - u / end), 0.75);
// direction of travel at entry i
function tangent(E, i) {
  const t = V3().copy(E[i].O).sub(E[Math.max(0, i - 2)].O);
  if (t.lengthSq() < 1e-10) t.copy(E[Math.min(E.length - 1, i + 2)].O).sub(E[i].O);
  return t.lengthSq() < 1e-10 ? t.set(1, 0, 0) : t.normalize();
}
/* seeded particles: a sample spawns one with chance per 16 ms of swing, kept the same from frame to frame by its time */
function sprinkle(S, chance, life, salt, fn) {
  const E = S.E, ch = chance * S.T.debris_pct / 100; if (ch <= 0) return;
  life *= S.T.debris_life_pct / 100;
  for (let i = 1; i < E.length; i++) {
    const e = E[i], id = Math.round((S.now - e.age) * 8) % 100003, dt = e.t - E[i - 1].t;
    if (dt <= 0 || e.age < 0 || e.age > life) continue;
    let want = 3 * ch * dt / 16, j = 0;
    while (want > 0 && j < 6) {
      const s = S.seed + salt + j * 101;
      if (hash(id, s) < want) { const h = x => hash(id, s + x); fn(e, i, e.age / 1000, e.age / life, h); }
      want -= 1; j++;
    }
  }
}

/* ---------------------------------------------------------------- shapes */
// rails: rows of [[point, colour, alpha, add], ...], the same count per row; neighbours are joined (soft edges come from
// a rail with alpha 0)
function rails(M, rows) {
  let prev = null;
  for (const r of rows) {
    if (M.nv + r.length > 15990) return;
    const ids = r.map(q => M.v(q[0], q[1], q[2], null, 0, q[3]));
    if (prev) for (let j = 0; j < ids.length - 1; j++) { M.tri(prev[j], prev[j + 1], ids[j]); M.tri(prev[j + 1], ids[j + 1], ids[j]); }
    prev = ids;
  }
}
// a ribbon across the arc between fraction f0 and f1 with its own colour / alpha on each side
function ribbon(M, A, f0, f1, c0, a0, c1, a1, add, prof, lift) {
  const rows = [];
  for (const q of A.list) {
    const p = prof(q), mid = f0;
    if (p.a <= 0.003) continue;
    rows.push([[A.P(q.e, mid + (f0 - mid) * p.w, lift), p.c0 || c0, a0 * p.a, add], [A.P(q.e, mid + (f1 - mid) * p.w, lift), p.c1 || c1, a1 * p.a, add]]);
  }
  rails(M, rows);
}
// a camera-facing line with soft edges: centre solid, both sides fading out
function glowLine(M, pts, W, cols, A, add) {
  const n = pts.length; if (n < 2) return; const T = V3(); let prev = null;
  for (let i = 0; i < n; i++) {
    if (M.nv + 3 > 15990) return;
    T.copy(pts[Math.min(n - 1, i + 1)]).sub(pts[Math.max(0, i - 1)]); if (T.lengthSq() < 1e-12) T.set(0, 1, 0); T.normalize();
    const w = (typeof W === 'number' ? W : W[i]) * M.lw, a = typeof A === 'number' ? A : A[i], c = Array.isArray(cols) ? cols[i] : cols;
    const ids = [M.v(pts[i], c, 0, T, w, add), M.v(pts[i], c, a, null, 0, add), M.v(pts[i], c, 0, T, -w, add)];
    if (prev) for (let j = 0; j < 2; j++) { M.tri(prev[j], prev[j + 1], ids[j]); M.tri(prev[j + 1], ids[j + 1], ids[j]); }
    prev = ids;
  }
}
// a flat polygon (fan) from points
function poly(M, pts, col, a, add, cols) {
  const ids = pts.map((p, i) => M.v(p, cols ? cols[i] : col, a, null, 0, add));
  for (let i = 1; i < ids.length - 1; i++) M.tri(ids[0], ids[i], ids[i + 1]);
}
// a seeded pair of axes for a tumbling flat piece
function axes(h, t, spin) {
  const a = V3().set(h(11) - 0.5, h(12) - 0.5, h(13) - 0.5).normalize(), b = V3().set(h(14) - 0.5, h(15) - 0.5, h(16) - 0.5).cross(a).normalize();
  const ang = spin * t * (h(17) - 0.5) * 2 + h(18) * 6.28, x = a.clone().multiplyScalar(Math.cos(ang)).addScaledVector(b, Math.sin(ang)), y = a.multiplyScalar(-Math.sin(ang)).addScaledVector(b, Math.cos(ang));
  return [x, y];
}
// a four-point star: two crossed needles (the long one along x)
function star(M, p, x, y, r, col, a, add) {
  const t = r * 0.13;
  poly(M, [p.clone().addScaledVector(x, r), p.clone().addScaledVector(y, t), p.clone().addScaledVector(x, -r), p.clone().addScaledVector(y, -t)], col, a, add);
  poly(M, [p.clone().addScaledVector(y, r * 0.7), p.clone().addScaledVector(x, t), p.clone().addScaledVector(y, -r * 0.7), p.clone().addScaledVector(x, -t)], col, a, add);
}
// flying glass: hard-edged triangles thrown off the edge
function shards(M, S, A, cols, chance, life, size, salt, up) {
  const sz = A.sz;
  sprinkle(S, chance, life, salt, (e, i, t, u, h) => {
    const T = tangent(S.E, i), v = T.multiplyScalar(0.6 + 2.4 * h(1)).addScaledVector(e.R, 0.3 + 1.6 * h(2)).addScaledVector(e.N, (h(3) - 0.5) * 1.4);
    const p = A.P(e, (h(4) - 0.35) * 0.9).addScaledVector(v, t * (1 - 0.45 * u)); p.y += up * t - 1.2 * t * t;
    const r = 2.3 * size * (0.45 + h(5)) * sz * (1 - u * u), [x, y] = axes(h, t, 9), col = cols[Math.floor(h(6) * cols.length)];
    const flash = h(7) < 0.18 && u < 0.5;
    poly(M, [p.clone().addScaledVector(x, r), p.clone().addScaledVector(x, -r * 0.55).addScaledVector(y, r * (0.3 + 0.5 * h(8))), p.clone().addScaledVector(x, -r * 0.35).addScaledVector(y, -r * 0.3)],
      flash ? WHITE : col, c01((1 - u) * 1.6), 0.35);
  });
}
function sparkles(M, S, A, col, chance, life, size, salt) {
  sprinkle(S, chance, life, salt, (e, i, t, u, h) => {
    const p = A.P(e, (h(1) - 0.6) * 1.6).addScaledVector(e.N, (h(2) - 0.5) * 0.3); p.y += (h(3) - 0.3) * 0.5 * t;
    const tw = Math.max(0, Math.sin(u * Math.PI)) * (0.65 + 0.35 * Math.sin(t * 40 + h(4) * 9));
    const x = V3().set(1, 0, 0).applyQuaternion(S.cam), y = V3().set(0, 1, 0).applyQuaternion(S.cam);
    star(M, p, x, y, 1.5 * size * (0.5 + h(5)) * A.sz * tw, col, tw, 1);
  });
}
// the soft light outside the cutting edge and fading inward
function halo(M, S, A, col, out, inw, a, end) {
  const g = S.T.glow_pct / 100; if (g <= 0) return;
  const rows = [];
  for (const q of A.list) {
    const p = tip(q.head, q.u, end * A.k); if (p <= 0) continue;
    const al = a * c01(1 - q.u / (end * A.k)) * (0.35 + 0.65 * p);
    rows.push([[A.P(q.e, -out * p), col, 0, 1], [A.P(q.e, 0.02), col, al * Math.min(1.6, g), 1], [A.P(q.e, inw * p), col, 0, 1]]);
  }
  rails(M, rows);
}

// the blazing spot riding the head of the cut (~90 ms): soft disc + a cross glint
function hotspot(M, S, A, col, scale) {
  const q = A.list[0]; if (!q) return;
  const g = c01(1 - q.age / (S.trail * 0.55)) * Math.min(1, S.T.glow_pct / 100); if (g <= 0.02) return;
  const p = A.P(q.e, 0.12), x = V3().set(1, 0, 0).applyQuaternion(S.cam), y = V3().set(0, 1, 0).applyQuaternion(S.cam), r = 0.42 * scale * (0.6 + 0.4 * g);
  const c = M.v(p, WHITE, 0.95 * g, null, 0, 0.8), ring = [];
  for (let j = 0; j <= 20; j++) { const a = j / 20 * Math.PI * 2; ring.push(M.v(p.clone().addScaledVector(x, Math.cos(a) * r).addScaledVector(y, Math.sin(a) * r), col, 0, null, 0, 1)); }
  for (let j = 0; j < 20; j++) M.tri(c, ring[j], ring[j + 1]);
  star(M, p, x, y, 0.5 * scale * g, mix(col, WHITE, 0.35), g, 0.8);
}

/* ---------------------------------------------------------------- 1. prism glass crescent */
function prism(M, S) {
  const L = palette(S, {hot: C(0xfaf6d4), body: C(0x35d7d6), deep: C(0x1d4fbf), glass: C(0x9ff0ed), halo: C(0x26c5cf), acc: C(0xffd45a), acc2: C(0x2560e0)});
  const A = arc(S, 2.7 * S.trail / Math.max(1, S.trail)), k = A.k; if (A.list.length < 2) return;
  halo(M, S, A, L.halo, 0.45, 0.5, 0.42, 2.0);
  // glass underside: deep, very thin
  ribbon(M, A, 0.5, 1.6, L.body, 0.45, L.deep, 0.03, 0.15, q => ({w: tip(q.head, q.u, 2.2 * k), a: c01(1.15 - q.u / (2.2 * k))}));
  // the body: cyan cooling to deep blue
  ribbon(M, A, 0.04, 0.82, L.body, 0.92, mix(L.body, L.deep, 0.65), 0.6, 0.12, q => {
    const cool = sm(0.7 * k, 1.8 * k, q.u);
    return {w: tip(q.head, q.u, 2.1 * k), a: c01(2.1 - q.u / k), c0: mix(L.body, L.deep, cool * 0.7), c1: mix(mix(L.body, L.deep, 0.65), L.deep, cool)};
  });
  // fine linework inside the glass: rungs between two hairlines
  const rung = [], inner = [];
  for (let j = 0; j < A.list.length; j++) {
    const q = A.list[j], p = tip(q.head, q.u, 1.8 * k); if (p <= 0.05) continue;
    inner.push(A.P(q.e, 0.76 * p));
    if (Math.floor(q.e.t / 5) !== Math.floor((A.list[j + 1] || q).e.t / 5)) rung.push({a: A.P(q.e, 0.34 * p), b: A.P(q.e, 0.73 * p), al: 0.55 * c01(1.6 - q.u / k)});
  }
  if (inner.length > 1) glowLine(M, inner, 0.012, L.glass, 0.6, 0.6);
  for (const r of rung) glowLine(M, [r.a, r.b], 0.007, L.glass, r.al, 0.6);
  // hard facets in the body
  sprinkle({E: S.E, T: S.T, now: S.now, seed: S.seed}, 0.3, S.trail * 1.8, 37, (e, i, t, u, h) => {
    const j = Math.max(0, i - 3 - Math.floor(h(1) * 7)), f = S.E[j], a = 0.1 + h(2) * 0.6, b = a + 0.3 + h(3) * 0.4;
    const P0 = A.P(e, a), P1 = A.P(f, a + (h(4) - 0.5) * 0.3);
    poly(M, [P0, P1, A.P(S.E[Math.max(0, i - 1)], b)], h(5) < 0.45 ? L.glass : h(5) < 0.75 ? L.acc2 : L.body, (0.5 + 0.3 * h(6)) * (1 - u), 0.15);
    glowLine(M, [P0, P1], 0.008, L.hot, 0.8 * (1 - u), 0.6);
  });
  // the second, gold crescent: a filled blade of its own, inside and below the teal one, with a white edge
  const gp = q => ({w: tip(q.head, q.u, 1.5 * k), a: c01(2 - q.u * 1.4 / k)});
  ribbon(M, A, 0.95, 1.45, L.acc, 0.92, L.acc, 0.35, 0.08, gp, -0.25);
  ribbon(M, A, 0.93, 1.02, L.hot, 0.95, L.hot, 0.7, 0.35, gp, -0.25);
  const hl = [], ha = [];
  for (const q of A.list) { if (q.u >= 1.5 * k) continue; hl.push(A.P(q.e, -0.45)); ha.push(0.8 * c01(1.4 - q.u / k)); }
  glowLine(M, hl, 0.012, L.acc, ha, 0.3);
  // the white-gold cutting edge + its hairline, which outlives the rest
  ribbon(M, A, -0.05, 0.17, L.hot, 1, mix(L.hot, L.body, 0.45), 0.9, 0.25, q => ({w: tip(q.head, q.u, 1.35 * k), a: c01(2.6 - q.u * 2 / k)}));
  const edge = [], ew = [], ea = [];
  for (const q of A.list) { if (q.u >= 2.65 * k) continue; edge.push(A.P(q.e, -0.04)); ew.push(0.022 * (1 - q.u / (2.65 * k)) + 0.005); ea.push(c01(1.3 - q.u / (2.65 * k))); }
  glowLine(M, edge, ew, mix(L.body, L.hot, 0.6), ea, 0.6);
  shards(M, S, A, [L.acc, L.body, L.glass, L.acc2, L.acc], 0.42, 560, 0.1, 71, 0.5);
  shards(M, S, A, [L.acc, L.body], 0.07, 560, 0.16, 207, 0.4);
  sparkles(M, S, A, L.hot, 0.11, 420, 0.13, 131);
  hotspot(M, S, A, L.halo, A.sz / 1.35);
}

/* ---------------------------------------------------------------- 2. azure plume */
function azure(M, S) {
  const L = palette(S, {hot: C(0xfff4e6), body: C(0x2f55ff), deep: C(0x17249a), glass: C(0x9c92c1), halo: C(0x5a3ad0), acc: C(0xf4c8c0), acc2: C(0xff9a4a)});
  const A = arc(S, 2.6), k = A.k; if (A.list.length < 2) return;
  halo(M, S, A, L.halo, 0.4, 1.2, 0.34, 1.9);
  const along = new Map(A.list.map((q, i) => [q, i / Math.max(1, A.list.length - 1)]));
  const body = q => tip(q.head, q.u, 1.8 * k) * (1 - sm(0.55 * k, 1.15 * k, q.u)) * (1 - sm(0.6, 1, along.get(q)));
  ribbon(M, A, 0.0, 0.95, L.body, 0.94, L.deep, 0.55, 0.05, q => ({w: body(q), a: c01(1.8 - q.u / k)}));
  // the tail frays into barbed blades, a few degrees off the path, each its own length
  if (A.list.length > 6) {
    const at = A.list.find(q => q.u >= 0.55 * k);
    if (at) {
      const T = tangent(S.E, at.i).negate(), fade = c01((2 - at.u / k) * 1.4) * c01(1.6 - A.list[0].u / k);
      for (let j = 0; j < 5; j++) {
        const h = x => hash(j * 11 + 3, S.seed + 141 + x), ang = (j - 2) * 0.17 + (h(1) - 0.5) * 0.12;
        const d = T.clone().applyAxisAngle(at.e.N, ang), side = V3().crossVectors(at.e.N, d).normalize(), len = (0.9 + 0.7 * h(2)) * A.sz / 1.35, root = A.P(at.e, 0.12 + 0.17 * j);
        const rows = [], rim = [];
        for (let q = 0; q <= 10; q++) {
          const f = q / 10, c = root.clone().addScaledVector(d, len * f).addScaledVector(side, len * 0.12 * (j - 2) * f * f), hw = 0.085 * A.sz * Math.pow(1 - f, 0.85) + 0.002;
          const P = c.clone().addScaledVector(side, hw), Q = c.clone().addScaledVector(side, -hw);
          rows.push([[P, L.body, fade * (1 - 0.5 * f), 0.15], [c, C(0x101a66), fade * (1 - 0.5 * f), 0], [Q, L.deep, fade * (1 - 0.6 * f), 0]]); rim.push(P);
        }
        rails(M, rows); glowLine(M, rim, 0.008, L.glass, fade * 0.8, 0.5);
      }
    }
  }
  const E = S.E;
  // the plume: five tall fronds fanned from one base on the swing path, S-curled, gold rimmed on both edges
  const gold = C(0xffc04a), navy = C(0x101a66);
  if (S.T.debris_pct > 0 && E.length > 6) {
    let total = 0; for (let i = 1; i < E.length; i++) total += E[i].O.distanceTo(E[i - 1].O);
    let i = 1, run = 0; for (; i < E.length - 2 && run < total * 0.62; i++) run += E[i].O.distanceTo(E[i - 1].O);
    const e = E[i], age = e.age - S.lag, life = S.trail * 2.5;
    if (age >= 0 && age < life) {
      const u = age / life, T = tangent(E, i), grow = 0.3 + 0.7 * sm(0, 0.16, u), al = c01((1 - u) * 2.4);
      const up = V3().set(0, 1, 0).multiplyScalar(0.55).addScaledVector(e.R, 0.6).addScaledVector(T, -0.7).normalize(), back = V3().copy(T).negate();
      back.addScaledVector(up, -back.dot(up)).normalize();
      for (let j = 0; j < 5; j++) {
        const h = x => hash(j * 7 + 1, S.seed + 73 + x), ang = -0.3 + 1.22 * j / 4 + (h(1) - 0.5) * 0.5;
        const d = up.clone().multiplyScalar(Math.cos(ang)).addScaledVector(back, Math.sin(ang)), side = back.clone().multiplyScalar(Math.cos(ang)).addScaledVector(up, -Math.sin(ang));
        const base = A.P(E[Math.max(1, Math.min(E.length - 1, Math.round(i + (j - 2) * E.length * 0.06)))], 0.3);
        const len = (j % 2 ? 1.5 : 2.55 - 0.1 * j) * (0.7 + 0.6 * h(2)) * (0.5 + 0.5 * sm(0, 0.12 + 0.14 * h(5), u)) * (1 + 0.18 * sm(0.45, 1, u)) * A.sz / 1.35, wid = len * (0.14 + 0.05 * h(3));
        const rows = [], l = [], r = [];
        for (let q = 0; q <= 22; q++) {
          const f = q / 22, bend = len * (0.34 * f * f * f - 0.1 * Math.sin(f * Math.PI * 1.6));
          const c = base.clone().addScaledVector(d, len * f * (1 - 0.12 * f * f)).addScaledVector(side, bend);
          c.y -= len * 0.1 * f * f * f;
          const hw = wid * Math.pow(Math.sin(Math.PI * Math.min(0.985, 0.04 + 0.95 * Math.pow(f, 0.75))), 0.9) * (0.85 + 0.15 * Math.sin(f * 13 + h(4) * 6)) + 0.003;
          const P = c.clone().addScaledVector(side, hw), Q = c.clone().addScaledVector(side, -hw), fa = al * (0.96 - 0.55 * f), root = mix(C(0xd8f4ff), L.body, sm(0, 0.3, f));
          rows.push([[P, mix(root, L.glass, 0.45), fa, 0.3], [c, mix(root, navy, 0.55 * Math.sin(Math.PI * f)), fa, 0.05], [Q, root, fa, 0.2]]);
          l.push(P); r.push(Q);
        }
        rails(M, rows);
        for (const [rim, sg] of [[l, 1], [r, -1]]) for (let b = 0; b < 2; b++) {   // curling flame licks forking off the edges
          const q = 7 + b * 6 + (sg < 0 ? 3 : 0), from = rim[q], fwd = rim[q + 3].clone().sub(from).normalize(), bl = wid * (2.3 - 0.5 * b) * (0.7 + 0.6 * h(20 + b));
          const lick = [], out = [];
          for (let m = 0; m <= 8; m++) {
            const g = m / 8, c = from.clone().addScaledVector(fwd, bl * g).addScaledVector(side, sg * bl * 0.55 * g * g), hw = wid * 0.3 * Math.pow(1 - g, 1.3) + 0.002;
            const P = c.clone().addScaledVector(side, sg * hw), Q = c.clone().addScaledVector(side, -sg * hw), fa = al * 0.85 * (1 - 0.6 * g);
            lick.push([[P, mix(L.body, L.glass, 0.6), fa, 0.2], [Q, L.body, fa, 0.1]]); out.push(P);
          }
          rails(M, lick); glowLine(M, out, out.map((v, m) => 0.014 * (1 - m / 9)), gold, al * 0.9, 0.2);
        }
        for (const rim of [l, r]) {
          const w = rim.map((v, q) => 0.028 * (1 - 0.75 * q / 22)), ra = rim.map((v, q) => al * (1 - 0.35 * q / 22));
          glowLine(M, rim, w.map(v => v * 3.2), gold, ra.map(v => v * 0.28), 1);
          glowLine(M, rim, w, gold, ra, 0.15);
        }
      }
    }
  }
  // inner second strand, lilac
  const s2 = [], w2 = [], a2 = [];
  for (const q of A.list) { const p = tip(q.head, q.u, 1.5 * k); if (p <= 0.02) continue; s2.push(A.P(q.e, 0.55 * (0.5 + 0.5 * p) + 0.2 * sm(0.3, 1.4, q.u), -0.12)); w2.push(0.008 + q.e.w * 0.07 * p); a2.push(c01(1.5 - q.u / k)); }
  glowLine(M, s2, w2, L.glass, a2, 0.4);
  // the spine: orange filament, then a white-hot line
  const sp = [], sw = [], sa = [], sc = [], scw = [];
  for (const q of A.list) {
    const p = tip(q.head, q.u, 2.5 * k); if (p <= 0.01) continue;
    const t = sm(0.35 * k, 1.6 * k, q.u);
    sp.push(A.P(q.e, -0.02)); sw.push(0.008 + q.e.w * A.sz * 0.06 * p * (1 - 0.7 * t)); sa.push(c01(1.3 - q.u / (2.5 * k)));
    sc.push(mix(L.hot, L.deep, t)); scw.push(L.hot);
  }
  if (sp.length > 1) {
    glowLine(M, sp.map((p, i) => A.P(A.list[i].e, -0.16)), sw.map(v => v * 0.6), L.acc2, sa.map((v, i) => v * (1 - sm(0.15 * k, 0.6 * k, A.list[i].u))), 0.55);
    glowLine(M, sp, sw.map(v => v * 1.6), L.body, sa.map(v => v * 0.25), 1);
    glowLine(M, sp, sw, sc, sa, 0.15);
    glowLine(M, sp, sw.map(v => v * 0.4), scw, sa.map((v, i) => v * c01(1.4 - A.list[i].u / k)), 0.5);
    // the hooked tip
    const h0 = A.list[0].e, T = tangent(E, E.length - 1), hook = [], hw = [];
    for (let j = 0; j <= 8; j++) { const s = j / 8; hook.push(A.P(h0, -0.02 - 0.5 * s * s).addScaledVector(T, h0.w * A.sz * (0.75 * s - 0.2 * s * s))); hw.push(0.03 * A.sz * (1 - s) + 0.002); }
    glowLine(M, hook, hw, L.hot, c01(1.3 - A.list[0].u / k), 0.45);
  }
    sparkles(M, S, A, L.hot, 0.07, 380, 0.13, 131);
  hotspot(M, S, A, L.glass, 0.55 * A.sz / 1.35);
}

/* ---------------------------------------------------------------- 3. sakura ice */
function sakura(M, S) {
  const L = palette(S, {hot: C(0xffffff), body: C(0xdad6ff), deep: C(0x8e8eb2), glass: C(0xaaa0ff), halo: C(0x9f9cf0), acc: C(0xffb8e0), acc2: C(0xe0103a)});
  const A = arc(S, 2.7), k = A.k; if (A.list.length < 2) return;
  halo(M, S, A, L.halo, 0.45, 0.6, 0.4, 1.9);
  // glass membrane + its inner hairline
  ribbon(M, A, 0.22, 1.4, L.glass, 0.55, L.deep, 0.1, 0.1, q => ({w: tip(q.head, q.u, 2.5 * k), a: c01(1.2 - q.u / (2.5 * k))}));
  const inr = [], inw = [], ina = [];
  for (const q of A.list) { const p = tip(q.head, q.u, 2.5 * k); if (p <= 0.02) continue; inr.push(A.P(q.e, 0.22 + 1.18 * p)); inw.push(0.012); ina.push(0.6 * c01(1.3 - q.u / (2.5 * k))); }
  glowLine(M, inr, inw, L.hot, ina, 0.4);
  // the hot band: full at once, fat ~100 ms, then thins fast
  ribbon(M, A, -0.02, 0.36, L.hot, 1, L.body, 0.85, 0.2, q => {
    const thin = 1 - 0.8 * sm(0.55 * k, 1.2 * k, q.u);
    return {w: tip(q.head, q.u, 2.3 * k) * thin, a: c01(2.3 - q.u / k)};
  });
  // one crimson silk ribbon (tapered to nothing at both ends, a soft red glow round it) and a thin companion
  const silk = q => 0.85 + 0.05 * Math.sin(q.e.t * 0.011 + S.seed);
  const rows = [], comp = [], ca = [], glow = [], gw = [], ga = [];
  for (const q of A.list) {
    const p = tip(q.head, q.u, 1.8 * k); if (p <= 0.01) continue;
    const f = silk(q), hw = 0.11 * Math.sin(Math.PI * c01(q.u / (1.8 * k) * 0.85 + 0.08)), al = c01(1.7 - q.u / k);
    rows.push([[A.P(q.e, f - hw, 0.08), mix(L.acc2, L.hot, 0.35), al, 0.1], [A.P(q.e, f, 0.08), L.acc2, al, 0], [A.P(q.e, f + hw, 0.08), L.acc2.clone().multiplyScalar(0.6), al * 0.8, 0]]);
    glow.push(A.P(q.e, f, 0.08)); gw.push(0.03 + q.e.w * A.sz * hw * 1.6); ga.push(0.35 * al);
    comp.push(A.P(q.e, f + 0.3 + 0.05 * Math.sin(q.e.t * 0.04), -0.1)); ca.push(al * 0.8);
  }
  glowLine(M, glow, gw, L.acc2, ga, 0.9);
  rails(M, rows);
  glowLine(M, comp, 0.009, L.acc2, ca, 0.2);
  // two white concentric hairlines, on parts of the arc only
  for (const [f, u0, u1] of [[-0.55, 0.15, 1.2], [0.75, 0.4, 1.7]]) {
    const pts = [], al = [];
    for (const q of A.list) { const v = q.u / k; if (v < u0 || v > u1) continue; pts.push(A.P(q.e, f)); al.push(0.55 * Math.sin(Math.PI * (v - u0) / (u1 - u0))); }
    glowLine(M, pts, 0.011, L.hot, al, 0.6);
  }
  // pink outer rim + white edge
  const rim = [], rw = [], ra = [], edge = [];
  for (const q of A.list) { const p = tip(q.head, q.u, 2.6 * k); if (p <= 0.01) continue; rim.push(A.P(q.e, -0.2 * p)); edge.push(A.P(q.e, -0.02)); rw.push(0.008 + 0.022 * p); ra.push(c01(1.3 - q.u / (2.6 * k))); }
  glowLine(M, rim, rw, L.acc, ra, 0.35);
  glowLine(M, edge, rw, L.hot, ra, 0.5);
  // ice bursting in clusters (the tip + two points along the arc): fat faceted crystals, a lit and a shaded face, a
  // white edge, very unequal in size and angle; they linger past the band, then break
  const base = C(0x7fbcff), shade = C(0xa9a6e8), E = S.E;
  let len0 = 0; for (let i = 1; i < E.length; i++) len0 += E[i].O.distanceTo(E[i - 1].O);
  [[0.93, 4], [0.62, 3], [0.3, 2]].forEach(([at, num], c) => {
    let run = 0, i = 1; for (; i < E.length - 1 && run < len0 * at; i++) run += E[i].O.distanceTo(E[i - 1].O);
    const e = E[i]; if (!e || S.T.debris_pct <= 0) return;
    const age = e.age - S.lag, life = S.trail * 2.45; if (age < 0 || age >= life) return;
    const u = age / life, T = tangent(E, i), grow = sm(0, 0.09, u), broke = sm(0.7, 1, u), al = c01((1 - u) * 3);
    for (let j = 0; j < num; j++) {
      const h = x => hash(c * 17 + j, S.seed + 83 + x), big = j < 2 ? 1 : 0.55 + 0.3 * h(1);
      const len = (0.75 + 0.65 * h(2)) * big * A.sz / 1.35 * grow * (1 - 0.55 * broke) * 1.15, wd = len * (0.17 + 0.07 * h(3));
      const d = V3().copy(e.R).addScaledVector(T, (h(4) - 0.7) * 1.8).addScaledVector(e.N, (h(5) - 0.5) * 1.2).normalize();
      const b0 = A.P(e, 0.1, (h(6) - 0.5) * 0.4).addScaledVector(T, (h(7) - 0.5) * 0.4).addScaledVector(d, len * 0.7 * broke), side = V3().crossVectors(d, e.N).normalize();
      const l = b0.clone().addScaledVector(d, len * 0.55).addScaledVector(side, wd), r = b0.clone().addScaledVector(d, len * 0.42).addScaledVector(side, -wd * 0.8), top = b0.clone().addScaledVector(d, len);
      const mid = b0.clone().addScaledVector(d, len * 0.45);
      poly(M, [b0, l, top], null, al * 0.95, 0.15, [L.body, L.hot, L.hot]);
      poly(M, [mid, top, r], null, al * 0.85, 0.1, [shade, L.hot, shade]);
      poly(M, [b0, mid, r], null, al * 0.85, 0, [base, base.clone().multiplyScalar(0.75), base.clone().multiplyScalar(0.7)]);
      glowLine(M, [b0, l, top, r], 0.009, L.hot, al * 0.85, 0.5);
    }
  });
  // the big swirl: a solid crescent of light sweeping ~250 degrees round the fighter, white outer edge, lavender
  // inside, crowned with leaning ice spikes that erupt, then shatter
  if (A.list.length > 4) {
    const age = A.list[0].age, u = age / (S.trail * 2.3), on = sm(0, 0.22, u + 0.08), al = c01((0.85 - u) * 4.5);
    if (al > 0) {
      // leaned toward the camera, so it reads as a broad crescent from a game camera instead of a flat hoop seen edge-on
      const C0 = A.list[0].e.G.clone(), Nm = V3().set(0, 0, 1).applyQuaternion(S.cam).multiplyScalar(0.55).add(V3().set(0, 1, 0)).normalize();
      const floor = p => { p.y = Math.max(p.y, 0.06); return p; };   // never cut off by the ground
      const e1 = V3().copy(A.list[0].e.O).sub(C0); e1.addScaledVector(Nm, -e1.dot(Nm)).normalize(); const e2 = V3().crossVectors(Nm, e1);
      const R0 = 1.75 * A.sz / 1.35, span = 3.84 * on, Wd = 0.36 * R0, rows = [], core = [], cw = [], ca = [];
      const at = f => { const a = -span * f + age * 0.003; return e1.clone().multiplyScalar(Math.cos(a)).addScaledVector(e2, Math.sin(a)); };
      const taper = f => Math.pow(Math.sin(Math.PI * c01(f)), 0.9);
      for (let q = 0; q <= 64; q++) {
        const f = q / 64, t = taper(f), dir = at(f), p = floor(C0.clone().addScaledVector(dir, R0)), w = Wd * 1.25 * t * (1 - 0.4 * sm(0.55, 1, u));
        rows.push([[p.clone().addScaledVector(dir, 0.07 * t), L.halo, 0, 1], [p, L.hot, al * t, 0.3], [floor(p.clone().addScaledVector(dir, -0.25 * w)), mix(L.glass, L.hot, 0.45), 0.95 * al * Math.min(1, t * 1.6), 0.15],
          [floor(p.clone().addScaledVector(dir, -0.6 * w)), L.glass, 0.75 * al * Math.min(1, t * 1.6), 0.1], [floor(p.clone().addScaledVector(dir, -w)), L.halo, 0, 0.3]]);
        core.push(p); cw.push(0.004 + 0.045 * t); ca.push(al * Math.min(1, t * 1.8));
      }
      rails(M, rows); glowLine(M, core, cw, L.hot, ca, 0.35);
      if (S.T.debris_pct > 0 && age > S.trail * 0.3) {
        const grow = sm(0.14, 0.3, u), broke = sm(0.62, 0.95, u), travel = V3();
        for (let j = 0; j < 10; j++) {
          const h = x => hash(j * 5 + 2, S.seed + 151 + x), f = 0.08 + 0.84 * (j + 0.1 + 0.8 * h(1)) / 10, t = taper(f), dir = at(f);
          travel.crossVectors(dir, Nm).normalize();
          const d = dir.clone().addScaledVector(travel, -0.6 + 1.05 * (h(2) - 0.5)).addScaledVector(Nm, 0.25 + 0.7 * h(3)).normalize();
          const len = R0 * (0.25 + 0.35 * h(4)) * grow * (0.35 + 0.65 * t) * (1 - 0.6 * broke), wd = len * (0.2 + 0.08 * h(5)), a1 = al * (1 - broke);
          const b0 = C0.clone().addScaledVector(dir, R0 - 0.05).addScaledVector(d, len * 0.9 * broke), sd = V3().crossVectors(d, Nm).normalize();
          const l = b0.clone().addScaledVector(d, len * 0.35).addScaledVector(sd, wd), r = b0.clone().addScaledVector(d, len * 0.3).addScaledVector(sd, -wd), top = b0.clone().addScaledVector(d, len);
          if (len <= 0.01 || a1 <= 0.01) continue;
          poly(M, [b0, l, top], null, a1, 0.15, [C(0x7fbcff), L.body, L.hot]);
          poly(M, [b0, top, r], null, a1 * 0.9, 0.05, [C(0x7fbcff), L.hot, C(0xa9a6e8)]);
          glowLine(M, [l, top, r], 0.007, L.hot, a1 * 0.8, 0.5);
        }
      }
    }
  }
  // broken ring arcs round the swing: bright partial circles about its middle
  if (A.list.length > 6 && S.T.glow_pct > 0) {
    const C0 = V3(), Nm = V3(); for (const q of A.list) { C0.add(q.e.G); Nm.add(q.e.N); } C0.divideScalar(A.list.length); Nm.normalize();
    const e0 = A.list[0].e, u = A.list[0].age / (S.trail * 2.1), rad = e0.O.distanceTo(C0), al = c01((1 - u) * 1.6) * Math.min(1, S.T.glow_pct / 100);
    const e1 = V3().copy(e0.O).sub(C0); e1.addScaledVector(Nm, -e1.dot(Nm)).normalize(); const e2 = V3().crossVectors(Nm, e1);
    if (al > 0 && rad > 0.2) [[0.86, 2.5, 1.2, -0.16], [1.34, 4.3, 0.9, 0.05]].forEach(([rf, a0, span, tilt], j) => {
      const pts = [], W = [], Al = [], R0 = rad * rf * (1 + 0.12 * u), start = a0 + hash(j, S.seed + 99) + u * (j % 2 ? -0.7 : 0.7);
      for (let i = 0; i <= 28; i++) { const f = i / 28, a = start + span * f, taper = Math.sin(Math.PI * f);
        pts.push(C0.clone().addScaledVector(e1, Math.cos(a) * R0).addScaledVector(e2, Math.sin(a) * R0).addScaledVector(Nm, Math.sin(a) * R0 * tilt));
        W.push(0.003 + 0.026 * taper * A.sz); Al.push(al * taper); }
      glowLine(M, pts, W.map(w => w * 2.5), L.halo, Al.map(v => v * 0.45), 1); glowLine(M, pts, W, L.hot, Al, 0.5);
    });
  }
  // petals: notched ovals tumbling down
  sprinkle(S, 0.45, 800, 53, (e, i, t, u, h) => {
    const T = tangent(S.E, i), p = A.P(e, (h(1) - 0.4) * 1.4).addScaledVector(T, (0.4 + 1.4 * h(2)) * t * (1 - 0.5 * u)).addScaledVector(e.R, (0.2 + 0.7 * h(3)) * t);
    p.y -= 0.4 * t; p.x += Math.sin(t * 9 + h(4) * 6) * 0.05; p.z += Math.cos(t * 7 + h(5) * 6) * 0.05;
    const r = (0.12 + 0.08 * h(6)) * A.sz, [x, y] = axes(h, t, 7), pt = (a, b) => p.clone().addScaledVector(x, a * r).addScaledVector(y, b * r);
    poly(M, [pt(-1, 0), pt(-0.72, 0.3), pt(-0.3, 0.55), pt(0.2, 0.68), pt(0.68, 0.56), pt(0.98, 0.26), pt(0.62, 0), pt(0.98, -0.26), pt(0.68, -0.56), pt(0.2, -0.68), pt(-0.3, -0.55), pt(-0.72, -0.3)], h(7) < 0.5 ? L.acc : mix(L.acc, L.hot, 0.6), c01((1 - u) * 1.8), 0.4);
  });
  sparkles(M, S, A, L.hot, 0.3, 450, 0.075, 131);
  hotspot(M, S, A, L.halo, 0.6 * A.sz / 1.35);
}

/* ---------------------------------------------------------------- 4. neon data laser */
function neon(M, S) {
  const L = palette(S, {hot: C(0xefe1fa), body: C(0xff5ae0), deep: C(0x5754ff), glass: C(0x855abd), halo: C(0xb79ae4), acc: C(0xb2c1f0), acc2: C(0x5754ff)});
  const A = arc(S, 2.2), k = A.k; if (A.list.length < 2) return;
  const E = S.E;
  halo(M, S, A, L.body, 0.35, 0.9, 0.22, 1.8);
  // the dot sheet between the rails
  const x = V3().set(1, 0, 0).applyQuaternion(S.cam), y = V3().set(0, 1, 0).applyQuaternion(S.cam);
  let dots = 0, run = 0, col = 0, last = null;
  for (const q of A.list) {
    const p = q.e.O; if (last) run += p.distanceTo(last); last = p;
    while (run >= 0.1 && dots < 420) {
      run -= 0.1; col++;
      const fade = c01(1 - q.u / (1.6 * k)) * tip(q.head, q.u, 2 * k);
      for (let j = 0; j < 7; j++) {
        const f = 0.12 + j * 0.13 + (col % 2) * 0.065, r = 0.042 * A.sz * (1 - 0.6 * j / 7) * (0.4 + 0.6 * fade);
        if (fade <= 0.05 || hash(col * 7 + j, S.seed + 4) < 0.12) continue;
        const c = A.P(q.e, f);
        poly(M, [c.clone().addScaledVector(x, r), c.clone().addScaledVector(y, r), c.clone().addScaledVector(x, -r), c.clone().addScaledVector(y, -r)], mix(L.body, L.glass, j / 7), 0.8 * fade, 0.5);
        dots++;
      }
    }
  }
  // the violet mass behind the main rail
  ribbon(M, A, 0.0, 0.5, L.halo, 0.65, L.deep, 0.0, 0.1, q => ({w: tip(q.head, q.u, 1.5 * k), a: c01(1.7 - q.u * 1.2 / k)}));
  // the rails: each its own radius, tilt and colour, collapsing to hairlines
  const R = [[0, 0, L.body, 1.9, 0.085, 0], [0.26, 0.14, L.deep, 1.6, 0.04, 12], [0.55, -0.16, L.acc, 1.4, 0.025, 22], [-0.24, -0.08, L.deep, 1.2, 0.01, 30]];
  for (const [f, lift, c, life, wd, lag] of R) {
    const pts = [], W = [], Al = [];
    for (const q of A.list) { if (q.age < lag) continue; const u = (q.age - lag) / S.trail; if (u >= life * k) continue;
      const thin = 1 - 0.75 * sm(0.75 * k, 1.45 * k, u);
      pts.push(A.P(q.e, f, lift)); W.push(wd * A.sz * thin * (0.3 + 0.7 * sm(0, 40, q.head)) + 0.003); Al.push(c01((1 - u / (life * k)) * 2.2)); }
    if (pts.length < 2) continue;
    glowLine(M, pts, W.map(w => w * 2.6 * Math.max(0, S.T.glow_pct / 100)), c, Al.map(a => a * 0.55), 1);
    glowLine(M, pts, W.map(w => w * 1.8), mix(c, C(0x1a0a45), 0.55), Al.map(a => a * 0.75), 0);
    glowLine(M, pts, W, c, Al, 0.05);
    glowLine(M, pts, W.map(w => w * 0.55), L.hot, Al, 0.35);
  }
  // overshoot needles off both ends, along the tangent
  const n = E.length, newest = A.list[0], oldest = A.list[A.list.length - 1];
  for (const [q, dir, len, c] of [[newest, 1, 1.5, L.acc], [oldest, -1, 1.1, L.deep]]) {
    const u = q.u / (1.5 * k); if (u >= 1) continue;
    const T = tangent(E, dir > 0 ? n - 1 : Math.min(n - 1, oldest.i + 2));
    for (let j = 0; j < 3; j++) {
      const f = [0, 0.3, -0.22][j], l = len * A.sz * (1 - 0.28 * j) * (0.8 + 0.4 * hash(j + (dir > 0 ? 0 : 5), S.seed + 8));
      const a = A.P(q.e, f), b = a.clone().addScaledVector(T, dir * l * (0.35 + 0.65 * sm(0, 0.3, u))), m = a.clone().lerp(b, 0.25);
      glowLine(M, [a, m, b], [0.006, 0.014 * (1 - u), 0.001], c, c01((1 - u) * 1.6), 0.6);
    }
  }
  // straight beams crossing through the head of the cut, gone in ~130 ms
  const bm = c01(1 - newest.age / (S.trail * 0.8));
  if (bm > 0 && S.T.debris_pct > 0) {
    const e = newest.e, T = tangent(E, n - 1), c = A.P(e, 0.25);
    [[0.45, L.body], [-0.55, L.deep], [0.12, L.acc]].forEach(([ang, col], j) => {
      const d = T.clone().applyAxisAngle(e.N, ang + (hash(j, S.seed + 40) - 0.5) * 0.25), l = (1.3 + 0.45 * hash(j, S.seed + 41)) * A.sz / 1.35;
      const pts = [c.clone().addScaledVector(d, -l), c, c.clone().addScaledVector(d, l)];
      glowLine(M, pts, [0.004, 0.09 * bm, 0.004], col, bm, 0.8);
      glowLine(M, pts, [0.002, 0.03 * bm, 0.002], L.hot, bm, 0.5);
    });
  }
  // star glint at the head
  const g = c01(1 - newest.age / (S.trail * 0.75));
  if (g > 0) { const p = A.P(newest.e, 0.02); star(M, p, x, y, 0.6 * A.sz * (0.4 + 0.6 * g), L.hot, g, 1); star(M, p, x, y, 0.2 * A.sz, L.body, g, 1); }
  // glitch blocks: square-edged, jumping every 66 ms
  const step = Math.floor(S.now / 66);
  sprinkle(S, 0.4, 420, 91, (e, i, t, u, h) => {
    const T = tangent(E, i), jx = hash(step, h(1) * 991) - 0.5, jy = hash(step, h(2) * 787) - 0.5;
    const p = A.P(e, (h(3) - 0.4) * 1.5).addScaledVector(T, jx * 0.35).addScaledVector(e.R, jy * 0.2);
    const w = (0.15 + 0.3 * h(4)) * A.sz * (1 - 0.5 * u), hh = w * (h(5) < 0.3 ? 0.55 : 0.16);
    const c = h(6) < 0.4 ? L.body : h(6) < 0.7 ? L.deep : h(6) < 0.88 ? L.acc : L.hot, pt = (a, b) => p.clone().addScaledVector(T, a * w).addScaledVector(e.R, b * hh);
    poly(M, [pt(-1, -1), pt(1, -1), pt(1, 1), pt(-1, 1)], c, c01((1 - u) * 2), 0.45);
  });
  sparkles(M, S, A, L.hot, 0.08, 360, 0.12, 131);
}

/* ---------------------------------------------------------------- 5. eclipse */
const flicker = S => S.now * 0.012;
function eclipse(M, S) {
  const L = palette(S, {hot: C(0xfff6e8), body: C(0xffb24a), deep: C(0x07030f), halo: C(0xe0246a), acc: C(0x9a5cff), acc2: C(0xe0246a), keep: ['deep']});
  const A = arc(S, 3), k = A.k; if (A.list.length < 2) return;
  const E = S.E, ended = S.endT >= 0;
  // the collapse: everything falls into the arc's middle once it has aged
  const mid = A.list[Math.floor(A.list.length / 2)].e, centre = A.P(mid, 0.4);
  const fall = q => sm(1.25 * k, 2.6 * k, q.u);
  const pull = (p, f) => p.lerp(centre, 0.25 * f * f);
  halo(M, S, A, L.halo, 0.95, 0.3, 0.5, 1.7);
  // the void: solid, covers what is behind it
  const vr = [];
  for (const q of A.list) {
    const f = fall(q), w = tip(q.head, q.u, 3 * k) * (1 - 0.6 * f); if (w <= 0.005) continue;
    const va = c01((2.3 * k - q.u) / (0.9 * k));
    vr.push([[pull(A.P(q.e, 0.02), f), L.deep, 0.96 * va, 0], [pull(A.P(q.e, 0.02 + 0.75 * w), f), L.deep, 0.93 * va, 0], [pull(A.P(q.e, 0.02 + 1.12 * w), f), L.deep, 0.0, 0]]);
  }
  rails(M, vr);
  // violet streaks swirling inside the void + motes
  for (const [f0, ph] of [[0.25, 0], [0.55, 2.4]]) {
    const pts = [], al = [];
    for (const q of A.list) { const p = tip(q.head, q.u, 2.6 * k), f = fall(q); if (p <= 0.02) continue; pts.push(pull(A.P(q.e, f0 * (0.5 + 0.5 * p) + 0.09 * Math.sin(q.e.t * 0.04 + ph)), f)); al.push(0.55 * p * (0.5 + 0.5 * Math.sin(q.e.t * 0.06 + ph + flicker(S)))); }
    glowLine(M, pts, 0.022, L.acc, al, 0.8);
  }
  sparkles(M, S, A, L.acc, 0.12, 500, 0.06, 143);
  // corona tongues outside the rim: uneven, flickering every 50 ms
  const flick = Math.floor(S.now / 50);
  sprinkle({E, T: S.T, now: S.now, seed: S.seed}, 0.9, S.trail * 1.9, 29, (e, i, t, u, h) => {
    const T = tangent(E, i), n1 = hash(flick, h(1) * 613), len = e.w * A.sz * (0.3 + 1.1 * h(2) * n1), wd = e.w * A.sz * (0.1 + 0.1 * h(3));
    const b = A.P(e, 0), d = V3().copy(e.R).addScaledVector(T, -0.9 - h(4)).normalize(), al = c01((1 - u) * 1.7);
    const rows = [];
    for (let j = 0; j <= 6; j++) {   // a curved, tapering tongue with soft edges
      const s = j / 6, c = b.clone().addScaledVector(d, len * s).addScaledVector(T, -len * 0.55 * s * s), hw = wd * (1 - s) + 0.004, col = mix(L.body, L.halo, s), a = al * (1 - s * 0.7);
      rows.push([[c.clone().addScaledVector(T, hw), col, 0, 0.7], [c, col, a, 0.6], [c.clone().addScaledVector(T, -hw), col, 0, 0.7]]);
    }
    rails(M, rows);
  });
  // white-hot rim, violet inner edge
  const rim = [], rw = [], ra = [], inr = [], iw = [], ia = [];
  for (const q of A.list) {
    const p = tip(q.head, q.u, 3 * k), f = fall(q); if (p <= 0.01) continue;
    rim.push(pull(A.P(q.e, 0), f)); rw.push(0.01 + 0.032 * p); ra.push(c01(1.5 - q.u / (2.4 * k)));
    inr.push(pull(A.P(q.e, 0.02 + 0.6 * p * (1 - 0.6 * f)), f)); iw.push(0.008 + 0.022 * p); ia.push(0.9 * c01(1.4 - q.u / (2.4 * k)));
  }
  glowLine(M, rim, rw.map(v => v * 2.4), L.body, ra.map(v => v * 0.6), 1);
  glowLine(M, rim, rw, L.hot, ra, 0.3);
  glowLine(M, inr, iw, L.acc, ia, 0.35);
  // embers drawn in toward the void
  sprinkle(S, 0.28, 450, 67, (e, i, t, u, h) => {
    const from = A.P(e, -0.5 - 1.2 * h(1), (h(2) - 0.5) * 1.2), to = A.P(e, 0.35), p = from.clone().lerp(to, u * u), back = from.clone().lerp(to, Math.max(0, u * u - 0.12));
    glowLine(M, [back, p], [0.003, 0.035 * A.sz * (1 - 0.5 * u)], h(3) < 0.5 ? L.body : L.acc, c01(u * 5) * c01((1 - u) * 3), 1);
  });
  // the flash ring where it falls in
  const oldest = A.list[A.list.length - 1], ea = ended ? S.now - S.endT - S.lag - S.trail * 1.95 : -1;
  if (ea > 0 && ea < 230 && oldest) {
    const u = ea / 230, x = V3().set(1, 0, 0).applyQuaternion(S.cam), y = V3().set(0, 1, 0).applyQuaternion(S.cam), r = A.sz * (0.2 + 1.05 * (1 - (1 - u) * (1 - u)));
    for (let j = 0; j < 14; j++) {
      const a = (j + hash(j, S.seed + 95) * 0.7) / 14 * Math.PI * 2, d = x.clone().multiplyScalar(Math.cos(a)).addScaledVector(y, Math.sin(a)), r1 = r * (0.5 + hash(j, S.seed + 97));
      glowLine(M, [centre.clone().addScaledVector(d, r1 * 0.35), centre.clone().addScaledVector(d, r1 * 0.7), centre.clone().addScaledVector(d, r1)], [0.004, 0.03 * (1 - u), 0.002], j % 2 ? L.body : L.acc, 1 - u, 0.8);
    }
    star(M, centre, x, y, 0.55 * A.sz * (1 - u), L.body, 1 - u, 1);
  }
}

/* ---------------------------------------------------------------- 6. starfall (constellation) */
function starfall(M, S) {
  const L = palette(S, {hot: C(0xffffff), body: C(0x8fd8ff), deep: C(0x3050c8), halo: C(0x7fa8ff), acc: C(0xffe9a8), acc2: C(0x8fd8ff)});
  const A = arc(S, 3.6), k = A.k; if (A.list.length < 2) return;
  const E = S.E, x = V3().set(1, 0, 0).applyQuaternion(S.cam), y = V3().set(0, 1, 0).applyQuaternion(S.cam);
  // a short bright crescent under it, so the hit still reads as a slash
  halo(M, S, A, L.halo, 0.3, 0.55, 0.45, 1.3);
  ribbon(M, A, 0.1, 1.55, L.acc2, 0.85, C(0x4a2fc8), 0.3, 0.1, q => ({w: tip(q.head, q.u, 1.8 * k), a: c01(1.8 - q.u / k)}));
  ribbon(M, A, -0.05, 0.34, L.hot, 1, L.body, 0.8, 0.3, q => ({w: tip(q.head, q.u, 1.6 * k), a: c01(2.2 - q.u * 1.5 / k)}));
  const thin = [], tw = [], ta = [];
  for (const q of A.list) { if (q.u >= 3 * k) continue; thin.push(A.P(q.e, 0)); tw.push(0.008); ta.push(0.5 * c01(1.2 - q.u / (3 * k))); }
  glowLine(M, thin, tw, L.halo, ta, 0.7);
  // comets thrown off the outer edge: long tapered tails
  sprinkle(S, 0.035, 520, 111, (e, i, t, u, h) => {
    const T = tangent(E, i), d = T.multiplyScalar(0.8).addScaledVector(e.R, 0.5 + 0.5 * h(1)).normalize(), head = A.P(e, -0.1).addScaledVector(d, (1.5 + 2.5 * h(2)) * t);
    const len = (0.8 + 0.7 * h(3)) * sm(0, 0.25, u), al = c01((1 - u) * 1.8);
    glowLine(M, [head.clone().addScaledVector(d, -len), head.clone().addScaledVector(d, -len * 0.3), head], [0.002, 0.022, 0.04], h(4) < 0.5 ? L.acc : L.body, [0, al * 0.7, al], 0.7);
    star(M, head, x, y, 0.09, L.hot, al, 0.8);
  });
  // stars at uneven spacing along the path: walk from the start of the stroke so each keeps its spot
  const stars = [];
  let run = 0, next = 0.04;
  for (let i = 1; i < E.length && stars.length < 9; i++) {
    run += E[i].O.distanceTo(E[i - 1].O);
    if (run < next) continue;
    const id = Math.round((S.now - E[i].age) * 8) % 100003, h = x0 => hash(stars.length * 13 + 1, S.seed + x0);
    stars.push({e: E[i], p: A.P(E[i], -0.15 + 0.65 * h(3), (h(5) - 0.5) * 0.35), h: h(7), id});
    next = run + 0.45 + 0.75 * h(9);
  }
  if (!stars.length) return;
  // born order = swing order; links grow star to star, then they flare one after another and go out
  const born = s => s.e.age - S.lag, m = S.T.debris_life_pct / 100;
  const flareAt = j => S.trail * 0.9 + j * 40;
  const endedAge = S.endT >= 0 ? S.now - S.endT : -1;
  for (let j = 1; j < stars.length; j++) {
    const a = stars[j - 1], b = stars[j], g = c01((born(b)) / 45), al = c01((S.trail * 1.8 * m - born(b)) / (S.trail * 0.8));
    if (g <= 0 || al <= 0) continue;
    const end = a.p.clone().lerp(b.p, g);
    glowLine(M, [a.p, end], 0.006, L.halo, 0.6 * al, 0.6);
  }
  stars.forEach((s, j) => {
    const age = born(s); if (age < 0) return;
    const al = c01((S.trail * 2.3 * m - age) / (S.trail * 0.7)); if (al <= 0) return;
    const pop = c01(age / 30), since = endedAge >= 0 ? endedAge - flareAt(j) + S.trail : -1;
    const fl = since > 0 && since < 90 ? Math.sin(Math.PI * since / 90) : 0;
    const big = j % 3 === 1, r = A.sz / 1.35 * (big ? 0.24 + 0.1 * s.h : 0.06 + 0.1 * s.h) * pop * (1 + (big ? 0.6 : 1.3) * fl) * (0.85 + 0.15 * Math.sin(S.now * 0.03 + j * 2.4));
    if (S.T.debris_pct <= 0) return;
    const tone = j % 2 ? L.acc : L.acc2, turn = (hash(j, S.seed + 91) - 0.5) * 1.05;
    const sx = x.clone().multiplyScalar(Math.cos(turn)).addScaledVector(y, Math.sin(turn)), sy = y.clone().multiplyScalar(Math.cos(turn)).addScaledVector(x, -Math.sin(turn));
    const c = M.v(s.p, tone, 0.3 * al, null, 0, 1), rim = [];   // the soft halo
    for (let q = 0; q <= 14; q++) { const a = q / 14 * Math.PI * 2; rim.push(M.v(s.p.clone().addScaledVector(x, Math.cos(a) * r * 1.8).addScaledVector(y, Math.sin(a) * r * 1.8), tone, 0, null, 0, 1)); }
    for (let q = 0; q < 14; q++) M.tri(c, rim[q], rim[q + 1]);
    star(M, s.p, sx, sy, r * 1.45, tone, al * 0.85, 0.7);
    star(M, s.p, sx, sy, r * 0.65, L.hot, al, 0.45);
    const dx = sx.clone().add(sy).normalize(), dy = sy.clone().sub(sx).normalize();
    if (fl > 0 || s.h > 0.6) star(M, s.p, dx, dy, r * (0.55 + 0.6 * fl), L.hot, al * 0.8, 0.8);
  });
  sparkles(M, S, A, L.hot, 0.14, 520, 0.06, 131);
  hotspot(M, S, A, L.halo, A.sz / 1.35);
  shards(M, S, A, [L.acc, L.acc2], 0.08, 500, 0.045, 71, 0.2);
}

/* ---------------------------------------------------------------- 7. twin helix */
function helix(M, S) {
  const L = palette(S, {hot: C(0xffffff), body: C(0x35d7d6), deep: C(0x0e5a78), halo: C(0x46c8e0), acc: C(0xffd96a), acc2: C(0xffd96a), glass: C(0xbff7ff)});
  const A = arc(S, 2.4), k = A.k; if (A.list.length < 2) return;
  halo(M, S, A, L.halo, 0.6, 1.2, 0.2, 1.7);
  // the cut itself: a glass crescent with a white edge
  ribbon(M, A, 0.04, 0.8, L.body, 0.7, L.deep, 0.15, 0.1, q => ({w: tip(q.head, q.u, 1.6 * k), a: c01(1.7 - q.u / k)}));
  ribbon(M, A, -0.04, 0.09, L.hot, 1, L.glass, 0.85, 0.3, q => ({w: tip(q.head, q.u, 1.5 * k), a: c01(2 - q.u * 1.4 / k)}));
  // the whole path's length, measured from the stroke's start so the winding stays put as it grows
  const run = new Map(); let d = 0;
  for (let i = 0; i < S.E.length; i++) { if (i) d += S.E[i].O.distanceTo(S.E[i - 1].O); run.set(S.E[i], d); }
  // the arc resampled about every 9 cm (newest first), so the coil stays round where the samples are far apart
  const fine = [], L0 = A.list;
  for (let i = 0; i < L0.length; i++) {
    const a = L0[i], b = L0[i + 1]; fine.push(Object.assign({r: run.get(a.e)}, a)); if (!b) break;
    const n = Math.min(12, Math.floor((run.get(a.e) - run.get(b.e)) / 0.09));
    for (let j = 1; j <= n && fine.length < 700; j++) {
      const f = j / (n + 1), l = (x, y) => x + (y - x) * f;
      fine.push({e: {O: a.e.O.clone().lerp(b.e.O, f), R: a.e.R.clone().lerp(b.e.R, f).normalize(), N: a.e.N.clone().lerp(b.e.N, f).normalize(), w: l(a.e.w, b.e.w)},
        u: l(a.u, b.u), head: l(a.head, b.head), age: l(a.age, b.age), r: l(run.get(a.e), run.get(b.e))});
    }
  }
  const crossings = [];
  [[L.body, L.deep, 0], [L.acc, L.acc.clone().multiplyScalar(0.45), Math.PI]].forEach(([front, back, ph], which) => {
    const rows = [], edge = [], ew = [], ea = [];
    let prevS = null;
    for (const q of fine) {
      const p = tip(q.head, q.u, 1.4 * k); if (p <= 0.01) continue;
      const th = q.r * 2.3 + ph + S.seed, open = 1 + 0.25 * sm(0.55 * k, 1.5 * k, q.u);
      const rad = 0.24 * open * (0.35 + 0.65 * sm(0, 60, q.head)), f = 0.35 + Math.cos(th) * rad, lift = Math.sin(th) * rad;
      const hw = 0.18 * p * (1 - 0.6 * sm(0.9 * k, 2 * k, q.u)), depth = (Math.sin(th) + 1) / 2;
      const col = mix(back, front, 0.3 + 0.7 * depth), al = c01(1.7 - q.u / k) * (0.6 + 0.4 * depth);
      rows.push([[A.P(q.e, f - hw, lift), mix(col, WHITE, 0.5 * depth), al, 0.25], [A.P(q.e, f, lift), col, al, 0.25], [A.P(q.e, f + hw, lift), col, al * 0.55, 0.25]]);
      edge.push(A.P(q.e, f - hw, lift)); ew.push(0.006 + 0.012 * p * depth); ea.push(al * depth);
      const side = Math.sin(th) >= 0;
      if (which === 0 && prevS !== null && side !== prevS) crossings.push(q);
      prevS = side;
    }
    rails(M, rows);
    glowLine(M, edge, ew, L.hot, ea, 0.4);
  });
  // the spine
  const sp = [], sw = [], sa = [];
  for (const q of A.list) { const p = tip(q.head, q.u, 2 * k); if (p <= 0.01) continue; sp.push(A.P(q.e, 0.35)); sw.push(0.007 + 0.022 * p); sa.push(c01(1.5 - q.u / k)); }
  glowLine(M, sp, sw.map(v => v * 3), L.halo, sa.map(v => v * 0.5), 1);
  glowLine(M, sp, sw, L.hot, sa, 0.35);
  // a glint where the ribbons cross
  const x = V3().set(1, 0, 0).applyQuaternion(S.cam), y = V3().set(0, 1, 0).applyQuaternion(S.cam);
  if (S.T.debris_pct > 0) for (const q of crossings) { const g = c01(1 - q.u / (1.3 * k)); if (g > 0) star(M, A.P(q.e, 0.35), x, y, 0.2 * A.sz * g, L.glass, g, 1); }
  shards(M, S, A, [L.acc, L.body, L.glass], 0.2, 480, 0.1, 71, 0.4);
  sparkles(M, S, A, L.hot, 0.12, 400, 0.1, 131);
  hotspot(M, S, A, L.halo, A.sz / 1.35);
}

/* ---------------------------------------------------------------- register */
// how long past "Lasts" each keeps drawing: its longest layer or its debris, whichever is later (ms)
const need = (mult, debris, extra) => (T, trail) => Math.max(trail * (mult - 1), T.debris_pct > 0 ? debris * T.debris_life_pct / 100 - trail : 0, 0) + (extra || 0) + 20;
/* the blade's samples turn a corner wherever the clip changes key, which a thin bright line shows as a polygon: the edge
   is rounded here (three running averages over neighbouring samples, the two ends stay on the blade) */
function smooth(E) {
  const n = E.length; if (n < 4) return E;
  let O = E.map(e => e.O.clone()), R = E.map(e => e.R.clone());
  for (let pass = 0; pass < 5; pass++) {
    const avg = L => L.map((v, i) => {
      const h = Math.min(7, i, n - 1 - i); if (!h) return v.clone();
      const o = V3(); for (let j = i - h; j <= i + h; j++) o.add(L[j]); return o.divideScalar(2 * h + 1);
    });
    O = avg(O); R = avg(R);
  }
  return E.map((e, i) => Object.assign({}, e, {O: O[i], R: R[i].normalize()}));
}
const add = (key, name, fn, ex) => SX.add(key, name, COMMON, ex, (M, S) => { M.premul(); fn(M, Object.assign({}, S, {E: smooth(S.E)})); });
add('prism', 'Prism crescent (glass, gold arcs, shards)', prism, need(2.7, 560));
add('azure', 'Azure plume (feathered blue flame)', azure, need(2.6, 520));
add('sakura', 'Sakura ice (white crescent, crystals, petals)', sakura, need(2.7, 800));
add('neon', 'Neon data laser (rails, glitch blocks)', neon, need(2.2, 420));
add('eclipse', 'Eclipse (black void, burning corona)', eclipse, need(3, 450, 260));
add('starfall', 'Starfall (linked stars flaring in turn)', starfall, (T, trail) => Math.max(trail * 3.6 * Math.max(1, T.debris_life_pct / 100), trail + 9 * 40) - trail + 20);
add('helix', 'Twin helix (two ribbons winding the arc)', helix, need(2.4, 480));
G.SLASHFX3D.ANIME = ['prism', 'azure', 'sakura', 'neon', 'eclipse', 'starfall', 'helix'];
})(window);

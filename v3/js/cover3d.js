'use strict';
/* Cover 3D (Mr D 2026-12-26): "ground cover: when toggled, paints cover over open spaces such as holes in the ground, or
   lakes or anything that has two ends between the start and end should be able to be covered. this can also extend to be able
   to create bridges between two points. this should be a toggle, not an asset paint, so anything used with this toggle on
   should be able to take on this feature."

   The Asset painter's Ground cover switch (page half: js/assetpaint.js), shared by World Studio 3D and the game. Load it
   right after js/cave3d.js, which asks it for the covers (at()).

   A stroke painted with the switch on looks for the gaps on its way (plan(): holes, gorges, lakes, streams, drops), and lays
   a cover from bank to bank over them; then the picked asset is painted as usual and lands on the cover. Outside gaps the
   ground stays as it is. The cover is stored as ordinary paint dabs in front of the asset's own:
     {a: 'deck', u, r (half width, m), h (height of its top there, m over the planet radius), k (which cover), t (thickness),
      m ('ground' | 'wood' | 'stone'), e + p (land brushes: how far the cover rises there, and its shape: soft | flat | cone)}
   The heights are stored, so digging under a cover, or filling it with water, never moves it.

   A covered spot has two grounds, exactly like the rock over a painted tunnel (js/cave3d.js info()): the top, which
   everything reads (walking, things, grass, paths, craters), and the ground under it, with its water. You can walk
   under a bridge. Where a cover lies on the ground, or less than its thickness over it, it is solid. */
const Cover3D = (function () {
const V3 = () => new THREE.Vector3(), WP = () => typeof WorldPaint !== 'undefined' ? WorldPaint : null;
const M = 18;        // floats per piece: a xyz, b xyz, half width, top a, top b, thickness, rise a, rise b, shape, middle xyz, reach, cover number
const AIR = .3;      // least room (m) under a cover: less = solid
const SHAPE = {soft: 0, flat: 1, cone: 2}, MADE = ['ground', 'wood', 'stone'];
const ASSET = {id: 'deck', label: 'Cover', group: 'Covers & bridges', kind: 'deck', hidden: true, r: 3};
if (typeof window !== 'undefined') (window.PAINT_EXTRA = window.PAINT_EXTRA || []).push(ASSET);
const smooth = k => k * k * (3 - 2 * k), rise = (q, sh) => { const k = Math.max(0, 1 - q); return sh === 1 ? smooth(Math.min(1, k / .3)) : sh === 2 ? k : smooth(k); };

/* ---------------------------------------------------------------- the covers of a world */
// L = the dab list. Fills w.dk (planet space) / w.dks (scene frame), w.dkG (one entry per cover); true if there are any
function table(w, L) { w.dkN = 0; w.dk = w.dks = null; w.dkG = []; const out = [], by = new Map(), R = w.R;
  L.forEach((d, i) => { if (d.a !== 'deck') return; let G = by.get(d.k); if (!G) by.set(d.k, G = {k: d.k, di: i, m: MADE.includes(d.m) ? d.m : 'ground', pts: []}); G.pts.push({u: V3().fromArray(d.u).normalize(), r: Math.max(.5, d.r || 3), h: d.h || 0, t: Math.max(.1, d.t || .5), e: d.e || 0, sh: SHAPE[d.p] || 0}); });
  for (const G of by.values()) { G.i = w.dkG.length; G.at = out.length; w.dkG.push(G); const P = G.pts;
    for (let i = 0; i < Math.max(1, P.length - 1); i++) { const a = P[i], b = P[i + 1] || a, m = a.u.clone().add(b.u).normalize();
      out.push(a.u.x, a.u.y, a.u.z, b.u.x, b.u.y, b.u.z, Math.max(a.r, b.r), a.h, b.h, a.t, a.e, b.e, a.sh, m.x, m.y, m.z, a.u.distanceTo(b.u) / 2 + Math.max(a.r, b.r) / R, G.i); }
    G.end = out.length; }
  if (!out.length) return false; w.dk = new Float64Array(out); w.dks = new Float64Array(out); w.dkN = out.length / M; return true; }
function turn(w) { if (!w.dkN) return; const v = V3(), a = w.dk, b = w.dks; for (let j = 0; j < a.length; j += M) for (const o of [0, 3, 13]) { v.set(a[j + o], a[j + o + 1], a[j + o + 2]).applyQuaternion(w.Q); b[j + o] = v.x; b[j + o + 1] = v.y; b[j + o + 2] = v.z; } }
const S = {d2: 0, q: 0, t: 0};
function near(T, j, nx, ny, nz) { const bx = T[j + 3] - T[j], by = T[j + 4] - T[j + 1], bz = T[j + 5] - T[j + 2], px = nx - T[j], py = ny - T[j + 1], pz = nz - T[j + 2], ll = bx * bx + by * by + bz * bz;
  const t = S.t = ll > 1e-14 ? Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / ll)) : 0; return S.d2 = (px - bx * t) ** 2 + (py - by * t) ** 2 + (pz - bz * t) ** 2; }
/* what the covers make of a spot whose ground (caves dug) is I (js/cave3d.js): the highest cover there wins.
   Sets I.top / vault / roofed / floor, I.deck = a cover raises the ground here */
const got = {base: 0, e: 0, th: 0, any: false};
function at(w, I, nx, ny, nz, T) { const surf = I.roofed ? I.top : I.floor, R = w.R, to = w._dkTo == null ? Infinity : w._dkTo; got.any = false; let top = surf + 1e-3;
  for (const G of w.dkG) { if (G.di > to) continue; let bd = Infinity, bj = -1, bt = 0;
    for (let j = G.at; j < G.end; j += M) { const mx = nx - T[j + 13], my = ny - T[j + 14], mz = nz - T[j + 15], rr = T[j + 16]; if (mx * mx + my * my + mz * mz > rr * rr) continue; const d = near(T, j, nx, ny, nz); if (d < bd) { bd = d; bj = j; bt = S.t; } }
    if (bj < 0) continue; const q = Math.sqrt(bd) * R / T[bj + 6]; if (q > 1) continue;
    const e0 = T[bj + 10] + (T[bj + 11] - T[bj + 10]) * bt, base = T[bj + 7] + (T[bj + 8] - T[bj + 7]) * bt, e = e0 > 0 ? e0 * rise(q, T[bj + 12]) : 0, h = Math.max(surf, base) + e;
    if (h > top) { top = h; got.any = true; got.base = base; got.e = e; got.th = T[bj + 9]; } }
  if (!got.any) return I; I.hit = I.deck = true;
  if (got.base - got.th > surf + AIR) { if (!I.roofed) I.vault = got.base - got.th; I.roofed = true; I.top = top; }
  else { I.top = top; if (!I.roofed) I.floor = top; }
  return I; }

/* ---------------------------------------------------------------- finding the gaps (the page, when a stroke ends) */
const ST = .5;       // metres between two looks
const go = (w, u, dir, d) => u.clone().multiplyScalar(Math.cos(d / w.R)).addScaledVector(dir, Math.sin(d / w.R)).normalize();
const look = (w, u) => { const h = w.hU(u); return {u, h, wet: !!(w.waterOn && w.waterU(u, h))}; };
/* from u outward along dir: the first bank = dry, level ground reached over a steep rise or out of water. {u, h, d} or null */
function bank(w, u, dir, L) { const s0 = look(w, u); let p = s0, steep = s0.wet, best = null;
  for (let d = ST; d <= L; d += ST) { const s = look(w, go(w, u, dir, d)); if (s.wet || s.h - p.h > .25) steep = true;
    const up = !s.wet && steep && (s.h >= s0.h + .7 || s0.wet), n = up ? look(w, go(w, u, dir, d + 1)) : null;
    if (up && !n.wet && Math.abs(n.h - s.h) < .35) { if (!best || s.h > best.h + .7) best = {u: s.u, h: s.h, d}; }
    if (best && d > best.d + 4) return best; p = s; }
  return best; }
const REACH = s => s.wet ? 90 : 34;
const inHole = (w, u) => { const s = look(w, u); return s.wet || w._ring(u, .5, 8).map(q => q.clone().addScaledVector(u, -q.dot(u)).normalize()).filter(d => bank(w, u, d, 34)).length >= 5; };
// the heights a taut line over (s, h) has: the upper hull
function hull(P, a, b) { const st = [a]; for (let i = a + 1; i <= b; i++) { while (st.length > 1) { const q = st[st.length - 1], o = st[st.length - 2]; if ((P[q].h - P[o].h) * (P[i].s - P[o].s) <= (P[i].h - P[o].h) * (P[q].s - P[o].s)) st.pop(); else break; } st.push(i); }
  const H = new Map(); for (let k = 0; k < st.length - 1; k++) { const p = P[st[k]], q = P[st[k + 1]]; for (let i = st[k]; i <= st[k + 1]; i++) H.set(i, p.h + (q.h - p.h) * (P[i].s - p.s) / Math.max(1e-6, q.s - p.s)); } if (st.length < 2) H.set(a, P[a].h); return H; }
/* U = the stroke's spots, r = brush radius, o = {arch, thick, made, e (rise of a land brush), p (its shape), all (cover the
   whole stroke once there is a gap: land brushes)}. Returns the dabs of the covers ([] = nothing to cover). */
function plan(w, U, r, o) { const R = w.R, P0 = U.filter((u, i) => !i || u.angleTo(U[i - 1]) * R > .2).map(u => u.clone().normalize()), own = P0.length; let lead = 0, tail = 0; if (!own) return [];
  const tanOf = (a, b) => b.clone().sub(a).addScaledVector(a, -b.clone().sub(a).dot(a)).normalize();
  if (own < 2 || P0[0].angleTo(P0[own - 1]) * R < .8 && own < 4) { const u = P0[0], s = look(w, u), dirs = w._ring(u, 1, 24).map(q => tanOf(u, q)), B = dirs.map(d => bank(w, u, d, REACH(s))); let best = null;
    if (B.every(b => b && b.d <= r + 1)) { const h = B.map(b => b.h).sort((a, b) => a - b)[12]; return dabs(w, [{u, h, own: true}], Math.max(r, ...B.map(b => b.d + .4)), o); }   // the brush is wider than the whole hole: one lid, over its lip all round
    const on = !!(o.item && w.caveU && (w.caveU(u) || {}).deck); if (!s.wet && !inHole(w, u) && r >= 1.5 && !on) { const low = [.6, 1].flatMap(k => w._ring(u, r * k, 16)).filter(q => { const g = look(w, q); return (g.wet || s.h - g.h > .8) && inHole(w, q); }); if (low.length > 2) return dabs(w, [{u, h: s.h, own: true}], r, o); }   // on a bridge or a bank, with open hole under the brush
    for (let i = 0; i < 12; i++) if (B[i] && B[i + 12]) { const d = B[i].d + B[i + 12].d + Math.abs(B[i].h - B[i + 12].h); if (!best || d < best.d) best = {d, a: B[i], b: B[i + 12]}; }
    if (!best) return []; o.lead = best.a.u; o.tail = best.b.u; P0.length = 0; P0.push(best.a.u, u, best.b.u); lead = tail = 1; }
  else { // an end left hanging in the gap goes on, the way it was heading, to the bank
    const len = P0.reduce((a, u, i) => a + (i ? u.angleTo(P0[i - 1]) * R : 0), 0), on = (list, e, other) => { let k = 1; while (k < list.length - 1 && list[k].angleTo(e) * R < 1.5) k++; const d = tanOf(e, list[k]).negate(), s = look(w, e); if (!s.wet && !inHole(w, e)) return null; const b = bank(w, e, d, REACH(s)); return b && (other || b.d <= len + r) ? b.u : null; };
    const h0 = inHole(w, P0[0]), h1 = inHole(w, P0[own - 1]), a = h0 && on(P0, P0[0], h1), b = h1 && on(P0.slice().reverse(), P0[own - 1], h0);
    if (a) { P0.unshift(a); lead = 1; o.lead = a; } if (b) { P0.push(b); tail = 1; o.tail = b; } }   // (the page paints the asset along these stretches too)
  // the ground along it, every half metre
  const P = []; let s = 0; for (let i = 0; i < P0.length; i++) { const a = P0[Math.max(0, i - 1)], b = P0[i], d = a.angleTo(b) * R, n = i ? Math.max(1, Math.ceil(d / ST)) : 1; for (let k = 1; k <= n; k++) { const u = a.clone().lerp(b, k / n).normalize(); if (i) s += d / n; P.push(Object.assign(look(w, u), {s, own: !(lead && i <= lead) && !(tail && i >= P0.length - tail)})); } }
  const n = P.length; if (n < 2) return [];
  // an end that found no bank: a pier, level with the other end / a little over the water
  const e0 = P[0], e1 = P[n - 1], pier = (e, f) => { if (!e.wet && !inHole(w, e.u)) return; const L = e.wet ? w.waterU(e.u, e.h).level + .6 : e.h; e.h = !f.wet && f.h > L ? f.h : L; e.wet = false; e.pier = true; }; pier(e0, e1); pier(e1, e0);
  // the brush reaches over a gap beside its middle line, with the far bank under it too: level with the line
  const side = P.map((p, i) => { if (p.wet) return false; const q = P[Math.min(n - 1, i + 1)], o2 = P[Math.max(0, i - 1)], d = V3().crossVectors(p.u, tanOf(o2.u, q.u)).normalize(); if (!(d.lengthSq() > .5) || i % 2) return false;
    return [1, -1].some(k => { let deep = false, l = p.h; const dir = d.clone().multiplyScalar(k); for (let x = ST; x <= r + 1.5; x += ST) { const g = look(w, go(w, p.u, dir, x)); if ((g.wet || l - g.h > .3) && (g.wet || p.h - g.h > .8)) deep = true; else if (deep && !g.wet && Math.abs(g.h - p.h) < .8) return true; l = g.h; } return false; }); });
  const gentle = i => { const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)]; return !P[i].wet && Math.abs(b.h - a.h) < .35 * Math.max(.1, b.s - a.s); };
  const depth = (H, a, b) => { let d = 0; for (let i = a; i <= b; i++) d = Math.max(d, H.get(i) - P[i].h); return d; }, wetIn = (a, b) => { for (let i = a; i <= b; i++) if (P[i].wet || P[i].pier) return true; return false; };
  const H0 = hull(P, 0, n - 1), spans = []; for (let i = 0; i < n; i++) { if (H0.get(i) - P[i].h < .3 && !P[i].wet) continue; let a = i, b = i; while (a > 0 && (H0.get(a) - P[a].h > .02 || P[a].wet)) a--; while (b < n - 1 && (H0.get(b) - P[b].h > .02 || P[b].wet)) b++; i = b;
    let x = a, y = b; while (x < y - 1 && gentle(x + 1) && !P[x].pier) x++; while (y > x + 1 && gentle(y - 1) && !P[y].pier) y--;   // from the lips of the gap, not from the far hilltops
    const H1 = hull(P, x, y); if (y > x + 1 && (wetIn(x, y) || depth(H1, x, y) >= .8)) spans.push([x, y, H1]); else if (depth(H0, a, b) >= 3.5) spans.push([a, b, H0]); }
  for (let i = 0; i < n; i++) if (side[i] && !spans.some(([a, b]) => i >= a && i <= b)) { let j = i; while (j + 2 < n && side[j + 2]) j += 2; const x = Math.max(0, i - 2), y = Math.min(n - 1, j + 2), H = new Map(); for (let k = x; k <= y; k++) H.set(k, P[k].h); spans.push([x, y, H]); i = y; }
  if (!spans.length) return []; const top = P.map(p => ({u: p.u, s: p.s, g: p.h, h: p.h, own: p.own}));
  for (const [a, b, H] of spans) for (let i = a; i <= b; i++) { const t = (P[i].s - P[a].s) / Math.max(.1, P[b].s - P[a].s); top[i].h = Math.max(top[i].h, H.get(i) + (o.arch || 0) * Math.sin(Math.PI * t)); }
  if (o.all) return dabs(w, top, r, o);
  const out = []; spans.sort((a, b) => a[0] - b[0]); const J = []; for (const [a, b] of spans) { const l = J[J.length - 1], x = Math.max(0, a - 1), y = Math.min(n - 1, b + 1); if (l && x <= l[1]) l[1] = Math.max(l[1], y); else J.push([x, y]); }
  J.forEach(([a, b]) => out.push(...dabs(w, top.slice(a, b + 1), r, o))); return out; }
let kN = 0;
function dabs(w, T, r, o) { const k = (Date.now() % 1e8) * 10 + (++kN % 10), rr = +(r + .4).toFixed(2), th = o.thick > 0 ? o.thick : Math.max(.4, Math.min(1.2, r * .16)), gap = Math.max(1, Math.min(2.5, r * .5)), out = []; let l = null;
  T.forEach((p, i) => { const last = i === T.length - 1; if (l && !last && p.s - l.s < gap && p.own === l.own) { const m = T[i + 1], a = (p.h - l.h) / Math.max(.1, p.s - l.s), b = (m.h - p.h) / Math.max(.1, m.s - p.s); if (Math.abs(a - b) < .15) return; }   // a kink in the line keeps its spot
    l = p; const x = {a: 'deck', u: p.u.toArray().map(v => +v.toFixed(6)), r: rr, h: +p.h.toFixed(2), k, t: +th.toFixed(2), m: o.made || 'ground'}; if (o.e > 0) { x.e = p.own === false ? 0 : +(+o.e).toFixed(2); x.p = o.p || 'soft'; } out.push(x); }); return out; }
/* whole places and landforms (regions, landform links) need solid ground: the gap under the brush is filled in level with
   its rim. Returns the dab to put in front of theirs, or null */
function solid(w, u, r) { const q = [look(w, u)]; for (const k of [.25, .5, .75, 1]) w._ring(u, r * k, 24).forEach(p => q.push(look(w, p))); const dry = q.filter(p => !p.wet).map(p => p.h).sort((a, b) => b - a); if (!dry.length) { const L = w.waterU(u, w.hU(u)); return L ? {a: 'land:plateau', u: u.toArray().map(v => +v.toFixed(5)), r: +(r * 1.3).toFixed(1), h: +(L.level + .8).toFixed(2)} : null; }
  const rim = dry[dry.length >> 2], low = q.filter(p => p.wet || p.h < rim - 1.5).length; const core = q.slice(0, 49).some(p => p.wet || p.h < rim - 1.5);   // a lake or hole that only touches the edge of the brush stays as it is
  return low < 3 || !core && low < q.length * .2 ? null : {a: 'land:plateau', u: u.toArray().map(v => +v.toFixed(5)), r: +(r * 1.3).toFixed(1), h: +rim.toFixed(2)}; }

/* ---------------------------------------------------------------- drawing */
const WOOD = 0x7a5636, STONE = 0x8f8b86;
function mesh(w, G) { const R = w.R, T = w.dk, pal = w.pal, P = G.pts, c = V3(); P.forEach(p => c.add(p.u)); if (c.lengthSq() < 1e-6) c.copy(P[0].u); c.normalize();
  const t1 = new THREE.Vector3(Math.abs(c.y) < .9 ? 0 : 1, Math.abs(c.y) < .9 ? 1 : 0, 0).cross(c).normalize(), t2 = V3().crossVectors(c, t1);
  const xy = u => { const x = u.dot(t1), y = u.dot(t2), h = Math.hypot(x, y), k = h < 1e-9 ? 0 : Math.atan2(h, u.dot(c)) * R / h; return [x * k, y * k]; }, uv = (x, y) => { const l = Math.hypot(x, y); if (l < 1e-9) return c.clone(); const a = l / R, k = Math.sin(a) / l; return c.clone().multiplyScalar(Math.cos(a)).addScaledVector(t1, x * k).addScaledVector(t2, y * k); };
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, rm = 0; P.forEach(p => { const [x, y] = xy(p.u); x0 = Math.min(x0, x - p.r); x1 = Math.max(x1, x + p.r); y0 = Math.min(y0, y - p.r); y1 = Math.max(y1, y + p.r); rm = Math.max(rm, p.r); });
  let st = Math.max(.3, Math.min(.8, rm / 6)); st = Math.max(st, Math.sqrt((x1 - x0) * (y1 - y0) / 45000)); x0 -= st; y0 -= st; const nx = Math.ceil((x1 - x0) / st) + 2, ny = Math.ceil((y1 - y0) / st) + 2;
  const len = [0]; for (let j = G.at; j < G.end; j += M) len.push(len[len.length - 1] + Math.hypot(T[j + 3] - T[j], T[j + 4] - T[j + 1], T[j + 5] - T[j + 2]) * R);
  // the cover at (x, y): in = metres inside its outline (below 0 = outside, or under the ground)
  const look1 = (x, y, far) => { const u = uv(x, y); let bd = Infinity, bj = G.at, bt = 0; for (let j = G.at; j < G.end; j += M) { const d = near(T, j, u.x, u.y, u.z); if (d < bd) { bd = d; bj = j; bt = S.t; } }
    const d = Math.sqrt(bd) * R, r = T[bj + 6], o = {x, y, u, in: r - d}; if (far && o.in < -st * 1.5) return o; const surf = w.hU(u), e0 = T[bj + 10] + (T[bj + 11] - T[bj + 10]) * bt, base = T[bj + 7] + (T[bj + 8] - T[bj + 7]) * bt, q = Math.min(1, d / r);
    o.g = surf; o.top = Math.max(surf, base) + (e0 > 0 ? e0 * rise(q, T[bj + 12]) : 0); o.low = base - T[bj + 9]; o.air = o.low > surf + AIR; o.in = Math.min(o.in, (o.top - surf + .015) * 3);
    const bx = V3().set(T[bj + 3] - T[bj], T[bj + 4] - T[bj + 1], T[bj + 5] - T[bj + 2]); if (bt === 0 && bj === G.at || bt === 1 && bj + M >= G.end) bt = V3().set(u.x - T[bj], u.y - T[bj + 1], u.z - T[bj + 2]).dot(bx) / Math.max(1e-14, bx.lengthSq());   // the round ends: the planks go on
    o.s = len[(bj - G.at) / M] + (len[(bj - G.at) / M + 1] - len[(bj - G.at) / M]) * bt; o.off = V3().set(u.x - T[bj], u.y - T[bj + 1], u.z - T[bj + 2]).dot(V3().crossVectors(u, bx).normalize()) * R; if (bx.lengthSq() < 1e-14) { o.s = y; o.off = x; } return o; };
  const N = []; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) N.push(look1(x0 + i * st, y0 + j * st, true));
  const top = {p: [], c: [], uv: []}, body = {p: [], c: []}, col = new THREE.Color(), g0 = pal.ground.map(h => new THREE.Color(h)), rk = new THREE.Color(pal.rock[1]), dirt = new THREE.Color(pal.dirt), made = G.m;
  const put = (A, o, h) => A.push(o.u.x * (R + h), o.u.y * (R + h), o.u.z * (R + h)), jit = o => Math.abs(Math.sin(o.x * 12.9898 + o.y * 78.233) * 43758.5453) % 1, a3 = V3(), b3 = V3(), n3 = V3();
  const cut = (a, b) => { const k = a.in / (a.in - b.in); return look1(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k); };
  const sideCol = (o, k) => { const j = jit(o); if (made === 'wood') col.set(WOOD).multiplyScalar(.62 + j * .2); else if (made === 'stone') col.set(STONE).multiplyScalar(.6 + j * .22); else col.copy(k ? dirt : rk).multiplyScalar(.72 + j * .25); };
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { const q = [N[j * nx + i], N[j * nx + i + 1], N[(j + 1) * nx + i + 1], N[(j + 1) * nx + i]]; if (!q.some(o => o.in > 0)) continue;
    const poly = [], edge = []; for (let k = 0; k < 4; k++) { const a = q[k], b = q[(k + 1) % 4]; if (a.in > 0) poly.push(a); if (a.in > 0 !== b.in > 0) { const o = a.in > 0 ? cut(a, b) : cut(b, a); o.rim = true; edge.push([poly.length, a.in > 0]); poly.push(o); } }
    for (let k = 1; k < poly.length - 1; k++) { const t = [poly[0], poly[k], poly[k + 1]], ctr = t[0];
      for (const o of t) { put(top.p, o, o.top); top.uv.push(o.off / 2, o.s / 2); } const f = top.p.length - 9; a3.set(top.p[f + 3] - top.p[f], top.p[f + 4] - top.p[f + 1], top.p[f + 5] - top.p[f + 2]); b3.set(top.p[f + 6] - top.p[f], top.p[f + 7] - top.p[f + 1], top.p[f + 8] - top.p[f + 2]); n3.crossVectors(a3, b3).normalize();
      if (made === 'ground') { const m = Math.sin(ctr.u.x * R * .21 + 1) + Math.sin(ctr.u.y * R * .17 + 2) + Math.sin(ctr.u.z * R * .19); col.copy(g0[0]).lerp(m > 0 ? g0[1] : g0[2], Math.min(1, Math.abs(m) * .35)); if (n3.dot(ctr.u) < .72) col.copy(rk).lerp(dirt, .35); col.offsetHSL(0, 0, (jit(ctr) - .5) * .035); } else col.setScalar(.92 + jit(ctr) * .08);
      for (let z = 0; z < 3; z++) top.c.push(col.r, col.g, col.b);
      if (t.some(o => o.air)) { for (const o of [t[0], t[2], t[1]]) put(body.p, o, o.low); sideCol(ctr); for (let z = 0; z < 3; z++) body.c.push(col.r * .8, col.g * .8, col.b * .8); } }
    // the rim: from the point where the outline leaves the square to where it enters it
    for (let k = 0; k < edge.length; k++) { if (!edge[k][1]) continue; const a = poly[edge[k][0]], b = poly[(edge[k][0] + 1) % poly.length]; if (!b.rim) continue; const lo = o => o.air ? o.low : Math.min(o.low, o.g - .3); if (a.top - lo(a) < .02 && b.top - lo(b) < .02) continue;
      put(body.p, a, a.top); put(body.p, a, lo(a)); put(body.p, b, lo(b)); put(body.p, a, a.top); put(body.p, b, lo(b)); put(body.p, b, b.top); sideCol(a, true); for (let z = 0; z < 6; z++) body.c.push(col.r, col.g, col.b); } }
  // what carries a wooden or stone bridge: posts / piers down to the ground (drawing only)
  if (made !== 'ground') { const box = (o, dir, wa, wb, h0, h1) => { const sd = V3().crossVectors(o.u, dir).normalize(), K = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => o.u.clone().addScaledVector(dir, a * wa / R).addScaledVector(sd, b * wb / R).normalize()); sideCol(o); for (let k = 0; k < 4; k++) { const a = K[k], b = K[(k + 1) % 4], pt = (u, h) => body.p.push(u.x * (R + h), u.y * (R + h), u.z * (R + h)); pt(a, h1); pt(a, h0); pt(b, h0); pt(a, h1); pt(b, h0); pt(b, h1); const f = k % 2 ? .8 : 1; for (let z = 0; z < 6; z++) body.c.push(col.r * f, col.g * f, col.b * f); } };
    const each = made === 'wood' ? 4 : 7, L = len[len.length - 1], n = Math.floor(L / each); for (let k = 1; k <= n; k++) { const s = (k - .5) * L / n; let i = 0; while (i < len.length - 2 && len[i + 1] < s) i++; const j = G.at + i * M, t = (s - len[i]) / Math.max(.01, len[i + 1] - len[i]), a = V3().set(T[j], T[j + 1], T[j + 2]), b = V3().set(T[j + 3], T[j + 4], T[j + 5]), m = a.clone().lerp(b, t).normalize(), dir = b.clone().sub(a).addScaledVector(m, -b.clone().sub(a).dot(m)).normalize(), sd = V3().crossVectors(m, dir).normalize(), r = T[j + 6];
      for (const q of made === 'wood' ? [-.8, .8] : [0]) { const o = look1(...xy(m.clone().addScaledVector(sd, q * r / R).normalize())); if (!o.air || o.low - o.g > 45) continue; if (made === 'wood') box(o, dir, .16, .16, o.g - .5, o.low + .1); else box(o, dir, .55, r * .72, o.g - .5, o.low + .1); } } }
  const fade = key => m => { m.onBeforeCompile = sh => { sh.uniforms.pbFade = w.cvFade; sh.fragmentShader = 'uniform float pbFade;\n' + sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n{ vec2 pbA = floor(gl_FragCoord.xy), pbH = floor(pbA * .5);\n  float pbB = fract(dot(pbH, vec2(.5, pbH.y * .75))) * .25 + fract(dot(pbA, vec2(.5, pbA.y * .75)));\n  if (pbB >= pbFade) discard; }'); }; m.customProgramCacheKey = () => key; return m; };
  const add = (A, mat, key) => { if (!A.p.length) return; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(A.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(A.c, 3)); if (A.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(A.uv, 2)); g.computeVertexNormals(); g.computeBoundingSphere(); w.geos.push(g); w.mats[key] = mat; const o = new THREE.Mesh(g, mat); o.renderOrder = -8; o.userData.deck = G; w.root.add(o); w.cvDecks.push(o); };
  const laid = made === 'ground' || typeof GroundPaint === 'undefined' ? null : made === 'wood' ? 'boardwalk' : 'slabs', off = {polygonOffset: true, polygonOffsetFactor: -1 - G.i % 4 * .5, polygonOffsetUnits: -2 - G.i % 4};
  if (laid) { const f = {}; fade('')(f); add(top, GroundPaint.material(w, laid, {mask: false, key: 'deck', patch: f.onBeforeCompile, opts: Object.assign({vertexColors: true, side: THREE.DoubleSide}, off)}), 'deckT' + G.i); }   // planks / slabs as the Paths & ground brushes lay them
  else add(top, fade('pbDeck')(w.nbMat(new THREE.MeshToonMaterial(Object.assign({vertexColors: true, gradientMap: w.grad, side: THREE.DoubleSide}, off)))), 'deckT' + G.i);
  add(body, fade('pbDeck')(w.nbMat(new THREE.MeshToonMaterial({vertexColors: true, gradientMap: w.grad, side: THREE.DoubleSide}))), 'deckB' + G.i); }

// after the world is laid out (js/cave3d.js finish()): what the generator put under a cover makes way; then the covers are drawn
function finish(w) { w.cvDecks = []; if (!w.dkN) return; if (!w.cvFade) w.cvFade = {value: 1}; const on = u => { const I = w.caveU(u); return !!(I && I.deck); };
  const drop = it => { w.setFade(it, 1); if (it.mesh.parent) it.mesh.parent.remove(it.mesh); if (w._dropStump) w._dropStump(it); it.dead = it.erased = true; it.regrowAt = 0; w.items.splice(w.items.indexOf(it), 1); for (let j = w.solids.length - 1; j >= 0; j--) if (w.solids[j].item === it) w.solids.splice(j, 1); };
  for (const it of w.items.slice()) if (!it.painted && on(it.u)) drop(it);
  const Z = new THREE.Matrix4().makeScale(0, 0, 0), u = V3();
  for (const c of w.cover) { if (c.wp) continue; let n = 0; for (let i = 0; i < c.hid.length; i++) { if (c.hid[i] >= 30000 || !on(u.set(c.us[i * 3], c.us[i * 3 + 1], c.us[i * 3 + 2]))) continue; c.hid[i] = 30000; c.im.setMatrixAt(i, Z); n++; } if (n) c.im.instanceMatrix.needsUpdate = true; }
  const keep = w._noDeck; w._noDeck = true; try { for (const G of w.dkG) mesh(w, G); } catch (e) { console.error('PB3 covers', e); } finally { w._noDeck = keep; } }

/* ---------------------------------------------------------------- the AI: one stands on a cover, the other right under it */
/* the next spot to walk to, kept until reached (now = seconds), or null. From below: the nearest end of that cover, where it
   meets the bank; from on top: the nearest spot beside it */
function way(w, f, uf, fu, ue, eu, now) { const R = w.R; if (f.dkW) { if (f.dkW.w === w && now < f.dkW.t && f.dkW.u.angleTo(uf) * R > 1.2) return f.dkW.u; f.dkW = null; }
  if (fu === eu || uf.angleTo(ue) * R > 14) return null; const I = w.caveU(uf); if (!I || !I.deck) return null; let best = null;
  if (fu) { let bd = Infinity; for (const G of w.dkG) for (const p of [G.pts[0], G.pts[G.pts.length - 1]]) { const d = p.u.angleTo(uf); if (d < bd) { bd = d; best = p.u; } } }
  else for (let r = 1.5; r < 24 && !best; r += 1.5) best = w._ring(uf, r, 16).find(q => { const J = w.caveU(q); return !(J && J.deck) && w.hU(q) < w.hU(uf) - 1; }) || null;
  if (best) f.dkW = {w, u: best.clone(), t: now + 6}; return best; }

return {ASSET, table, turn, at, plan, solid, finish, way, bank, MADE};
})();
if (typeof window !== 'undefined') window.Cover3D = Cover3D;

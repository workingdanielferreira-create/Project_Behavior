'use strict';
/* Landscape composer (Daniel 2026-12-14): makes the parts of a planet fit together.

   1. LINKS - after the mountains, valleys and hills are placed (world3d.js _buildTerrain), each one can grow features
      that tie it to its neighbours: a mountain gets foothills, a twin, a crater, a moat, a ridge to the next mountain ...;
      a valley gets a pass between two mountains, a river run, a fork, a lake basin, a confluence with the next valley ...;
      hill groups gather at mountain feet, line valley banks, ring a hollow, climb towards a peak ... 12 links per kind
      (MOUNTAIN / VALLEY / HILL below), all built from the terrain's three pieces: round blobs (+ / -), ridge strips
      (add along a path) and carve strips (pull the ground down to a floor, applied last: gorges, craters, flat tops).
   2. STYLES - ready-made sets of links (Alpine, Canyonlands, Volcanic ...), or Custom = the ticked lists.
   3. ZONES - the land is read back (peak / high / slope foot / plain / valley floor / shore) and the other parts follow it:
      trees grow in the feet and valleys, not on the peaks; rocks gather at cliff feet; crystals on peaks and in gorges;
      buildings on the plains (want() weights, used by world3d.js freeU / cover).
   Nothing here runs unless terrain.compose is on, so older worlds come out exactly as before. */
const Landscape = (function () {
  // [id, label, what it does]
  const MOUNTAIN = [
    ['foothills', 'Foothills', 'Rounded hills gather round its foot.'],
    ['twin', 'Twin peak', 'A second peak next to it, joined by a saddle ridge.'],
    ['satellites', 'Satellite peaks', '2-4 small peaks stand round it.'],
    ['spur', 'Spur range', 'A chain of falling peaks runs out from it.'],
    ['caldera', 'Crater (volcano)', 'Its summit is sunk into a crater (a crater lake when Water allows).'],
    ['cleft', 'Cleft pass', 'A narrow pass splits it in two; you can run through.'],
    ['tarn', 'Shoulder lake', 'A small hollow on its shoulder holds a lake.'],
    ['moat', 'Moat valley', 'A ring valley runs round its foot.'],
    ['mesa', 'Flat top (mesa)', 'Its top is cut flat: a plateau to fight on.'],
    ['stairs', 'Hill stairs', 'Hills step up to it, smallest furthest out.'],
    ['bridge', 'Ridge bridge', 'A ridge joins it to the nearest other mountain.'],
    ['horseshoe', 'Horseshoe', 'A curved ridge of peaks wraps a sunk basin beside it.']];
  const VALLEY = [
    ['pass', 'Mountain pass', 'A pass is cut through the saddle between the two mountains nearest to it.'],
    ['river', 'River run', 'A long winding channel runs from the nearest mountain foot out over the plain.'],
    ['fork', 'Fork', 'It splits into two channels at its end.'],
    ['basin', 'Lake basin', 'It ends in a deep round basin (a lake when Water allows).'],
    ['banks', 'Hill banks', 'Rounded hills line both its sides.'],
    ['rims', 'Canyon rims', 'Raised lips run along both edges, like a canyon.'],
    ['ring', 'Ring valley', 'It wraps round the nearest mountain (or itself) in a ring.'],
    ['switchback', 'Switchbacks', 'A zig-zag channel runs on from its end.'],
    ['confluence', 'Confluence', 'A channel joins it to the nearest other valley.'],
    ['steps', 'Waterfall steps', 'A channel drops away from it in steps, into a pool.'],
    ['sinkhole', 'Sinkhole', 'A deep round pit at its end.'],
    ['delta', 'Delta', 'It fans out into shallow channels with little islands between.']];
  const HILL = [
    ['cluster', 'Cluster', 'A clump of 3-5 hills.'],
    ['chain', 'Rolling chain', 'A curving line of hills.'],
    ['skirt', 'Mountain skirt', 'Hills gather at the foot of the nearest mountain.'],
    ['bank', 'Valley bank', 'Hills line the nearest valley.'],
    ['stair', 'Stairway', 'Hills grow taller step by step towards the nearest mountain.'],
    ['amphitheatre', 'Amphitheatre', 'A ring of hills round a sunk arena floor.'],
    ['twin_domes', 'Twin domes', 'Two hills joined by a saddle.'],
    ['flat_hill', 'Flat-top hill', 'A wide hill with its top cut flat.'],
    ['bowl', 'Crater hill', 'A hill with a hollow on top (a little lake when Water allows).'],
    ['islets', 'Islets', 'Small hills standing in a sunk pond.'],
    ['drumlins', 'Drumlins', 'Long, low hills all lying the same way.'],
    ['arena_rim', 'Arena rim', 'An arc of hills framing the start clearing.']];
  const ids = L => L.map(x => x[0]);
  // ready-made sets: [label, mountain links, valley links, hill links]
  const STYLES = {
    custom: ['Custom (the ticked links)'],
    balanced: ['Balanced', ids(MOUNTAIN), ids(VALLEY), ids(HILL)],
    alpine: ['Alpine', ['twin', 'satellites', 'spur', 'tarn', 'bridge', 'stairs'], ['pass', 'river', 'steps', 'basin', 'confluence'], ['skirt', 'stair', 'chain', 'bank']],
    canyonlands: ['Canyonlands', ['mesa', 'cleft', 'moat', 'horseshoe'], ['rims', 'switchback', 'fork', 'sinkhole', 'confluence', 'delta'], ['flat_hill', 'drumlins', 'bank']],
    volcanic: ['Volcanic', ['caldera', 'satellites', 'moat', 'foothills', 'cleft'], ['ring', 'sinkhole', 'basin', 'fork'], ['bowl', 'cluster', 'skirt']],
    rolling: ['Rolling country', ['foothills', 'stairs', 'mesa'], ['river', 'banks', 'basin', 'delta'], ['cluster', 'chain', 'twin_domes', 'drumlins', 'arena_rim']],
    lakeland: ['Lakeland', ['tarn', 'moat', 'caldera', 'foothills'], ['basin', 'river', 'confluence', 'delta', 'ring'], ['islets', 'bowl', 'bank', 'cluster']],
    fortress: ['Fortress arena', ['horseshoe', 'bridge', 'mesa', 'cleft'], ['pass', 'ring', 'rims'], ['arena_rim', 'amphitheatre', 'flat_hill']]};

  /* compose(K): K = the terrain builder's kit {R, T, flat, rnd, r, add, strip, along, beyond, away, spot, lake, mC, vC, hC}
     mC = mountains [{c, rad, H}], vC = valleys [{c, e, rad, D}], hC = hill spots [{c, rad, H}] (unit vectors, metres). */
  // the link tables for kit K (shared by compose() and the Asset painter's one(); building them draws no random numbers).
  // ov = sizes of a painted hill group {hH, hR}
  function kit(K, ov) {
    const T = K.T, R = K.R, r = K.r, rnd = K.rnd, P2 = Math.PI * 2;
    const hH = ov && ov.hH ? ov.hH : T.hill_form === 'domes' ? Math.max(1, T.hill_height_m) : Math.max(2.5, T.hill_height_m * 2), hR = ov && ov.hR ? ov.hR : Math.max(3, T.hill_size_m || 10);
    const vD = Math.max(1.5, T.valley_depth_m || 6), gw = Math.max(2, T.gorge_width_m || 6);
    // ---- pieces
    const dome = (c, rad, H) => { for (let k = 0; k < 3; k++) K.add(k ? K.away(c, rad * r(0, .07)) : c, rad * (1 - k * .3), H / 3, 1); };
    const peak = (c, rad, H, sh) => K.add(c, rad, H, sh || r(1.05, 1.25));
    const ridge = (a, b, w, hA, hB) => K.strip(a, b, w, hA, hB == null ? hA : hB, 0);
    const carve = (a, b, w, fA, fB) => K.strip(a, b, w, fA, fB == null ? fA : fB, 1);
    const pit = (c, rad, floor) => K.strip(c, c, rad, floor, floor, 1);
    const at = (c, a, d) => K.along(c, a, d);
    const toward = (a, b, d) => { const ang = a.angleTo(b) * R; return ang < 1e-3 ? a.clone() : a.clone().lerp(b, Math.min(1, d / ang)).normalize(); };
    const side = (a, b) => new THREE.Vector3().crossVectors(a, b).normalize();
    const off = (p, s, d) => p.clone().addScaledVector(s, d / R).normalize();
    const near = (L, c, skip) => { let best = null, bd = Infinity; for (const o of L) { if (o === skip) continue; const d = o.c.angleTo(c) * R; if (d < bd) { bd = d; best = o; } } return best && bd < Math.PI * R * .6 ? best : null; };
    const wind = (a, b, w, f0, f1, wig) => { const L = a.angleTo(b) * R, n = Math.max(2, Math.ceil(L / 7)), s = side(a, b), ph = r(0, 6.28); let prev = a;   // a winding carve
      for (let q = 1; q <= n; q++) { const t = q / n; let u = a.clone().lerp(b, t).normalize(); if (q < n && s.lengthSq() > .5) u = off(u, s, Math.sin(t * Math.PI) * Math.sin(t * 6 + ph) * (wig || w * .9));
        carve(prev, u, w, f0 + (f1 - f0) * (q - 1) / n, f0 + (f1 - f0) * t); prev = u; } };
    const ringCarve = (c, rad, w, floor) => { const n = Math.max(10, Math.ceil(rad / 4)); let prev = at(c, 0, rad); for (let k = 1; k <= n; k++) { const p = at(c, k / n * P2, rad); carve(prev, p, w, floor); prev = p; } };
    // ---- mountain links
    const M = {
      foothills: m => { const n = 3 + (rnd() * 3 | 0), a0 = r(0, P2); for (let k = 0; k < n; k++) { const rr = m.rad * r(.22, .36); dome(at(m.c, a0 + k / n * P2 + r(-.3, .3), m.rad * r(.9, 1.15) + rr * .3), rr, Math.max(hH, m.H * r(.1, .2))); } },
      twin: m => { const c2 = at(m.c, r(0, P2), m.rad * r(.8, 1.05)); peak(c2, m.rad * r(.6, .8), m.H * r(.7, .95)); ridge(m.c, c2, m.rad * .32, m.H * .42, m.H * .36); },
      satellites: m => { const n = 2 + (rnd() * 3 | 0), a0 = r(0, P2); for (let k = 0; k < n; k++) peak(at(m.c, a0 + k / n * P2 + r(-.4, .4), m.rad * r(1.05, 1.45)), m.rad * r(.28, .4), m.H * r(.3, .5)); },
      spur: m => { const a = r(0, P2); let prev = m.c, ph = m.H * .5; for (let k = 1; k <= 3 + (rnd() * 2 | 0); k++) { const p = at(m.c, a + r(-.15, .15), m.rad * (.75 + k * .45)), h = m.H * Math.max(.15, .62 - k * .13);
        peak(p, m.rad * r(.3, .4), h); ridge(prev, p, m.rad * .22, ph * .55, h * .55); prev = p; ph = h; } },
      caldera: m => { pit(m.c, m.rad * .26, m.H * .5); K.lake(m.c, m.rad * .24); },
      cleft: m => { const a = r(0, P2), e1 = at(m.c, a, m.rad * 1.15), e2 = at(m.c, a + Math.PI, m.rad * 1.15), w = Math.max(gw, m.rad * .16);
        carve(e1, m.c, w * .5, 0, m.H * .12); carve(m.c, e2, w * .5, m.H * .12, 0); },
      tarn: m => { const p = at(m.c, r(0, P2), m.rad * .5); pit(p, m.rad * .2, m.H * .3); K.lake(p, m.rad * .18); },
      moat: m => { ringCarve(m.c, m.rad * 1.02, Math.max(gw, m.rad * .15) * .5, -vD * .7); K.lake(m.c, m.rad * 1.15); },
      mesa: m => pit(m.c, m.rad * .55, m.H * .62),
      stairs: m => { const a = r(0, P2); for (let k = 0; k < 3; k++) dome(at(m.c, a, m.rad * (.95 + k * .38)), m.rad * .3, Math.max(hH, m.H * (.36 - k * .1))); },
      bridge: m => { const o = near(K.mC, m.c, m.src); if (!o) return M.twin(m); ridge(m.c, o.c, Math.min(m.rad, o.rad) * .3, m.H * .38, o.H * .38); },
      horseshoe: m => { const bc = at(m.c, r(0, P2), m.rad * 1.35), rr = m.rad * .85, a0 = r(0, P2); let prev = null;
        for (let k = 0; k <= 4; k++) { const p = at(bc, a0 + (k / 4) * Math.PI * 1.35, rr), h = m.H * r(.45, .65); peak(p, m.rad * .32, h); if (prev) ridge(prev, p, m.rad * .22, h * .5); prev = p; }
        K.add(bc, rr * .7, -vD * .6, 1); K.lake(bc, rr * .6); }};
    // ---- valley links
    const V = {
      pass: v => { const a = near(K.mC, v.c), b = a && near(K.mC, a.c, a); if (!a || !b) return V.river(v); const mid = a.c.clone().lerp(b.c, .5).normalize(), s = side(a.c, b.c), d = Math.min(a.rad, b.rad) * 1.1;
        carve(off(mid, s, -d), mid, Math.max(gw, d * .25) * .5, 0, -vD * .3); carve(mid, off(mid, s, d), Math.max(gw, d * .25) * .5, -vD * .3, 0); },
      river: v => { const m = near(K.mC, v.c), a = m ? toward(m.c, v.c, m.rad * .9) : v.c, b = K.beyond(m ? m.c : v.e, a, (m ? m.rad : v.rad) * 2.6 + 10); wind(a, b, Math.max(gw * .5, v.rad * .2), -vD * .35, -vD * .7, v.rad * .5); },
      fork: v => { const a = r(0, P2); for (const s of [-.6, .6]) { const e = at(v.e, a + s, v.rad * 1.4); wind(v.e, e, Math.max(gw * .5, v.rad * .18), -v.D * .8, 0); } },
      basin: v => { K.add(v.e, v.rad * .75, -v.D * 1.1, 1); K.lake(v.e, v.rad * .7); },
      banks: v => { const s = side(v.c, v.e); for (const t of [.2, .75]) for (const sg of [-1, 1]) { const p = off(v.c.clone().lerp(v.e, t).normalize(), s, sg * v.rad * 1.15); dome(p, hR * r(.7, 1), hH * r(.8, 1.2)); } },
      rims: v => { const s = side(v.c, v.e); if (s.lengthSq() < .5) return V.ring(v); for (const sg of [-1, 1]) ridge(off(v.c, s, sg * v.rad * .85), off(v.e, s, sg * v.rad * .85), v.rad * .28, v.D * .45); },
      ring: v => { const m = near(K.mC, v.c); if (m) { ringCarve(m.c, m.rad * 1.05, Math.max(gw, m.rad * .14) * .5, -v.D * .6); K.lake(m.c, m.rad * 1.2); } else ringCarve(v.c, v.rad * 1.3, v.rad * .2, -v.D * .5); },
      switchback: v => { let p = v.e, a = r(0, P2), f = -v.D * .6; for (let k = 0; k < 4; k++) { const q = at(p, a + (k % 2 ? .9 : -.9), v.rad * .8), f2 = f * .75; carve(p, q, Math.max(gw * .5, v.rad * .15), f, f2); p = q; f = f2; } },
      confluence: v => { const o = near(K.vC, v.e, v); if (!o) return V.fork(v); wind(v.e, o.c, Math.max(gw * .5, v.rad * .2), -v.D * .6, -o.D * .6, v.rad * .4); },
      steps: v => { let p = v.e; const a = r(0, P2); for (let k = 1; k <= 3; k++) { const q = at(p, a + r(-.2, .2), v.rad * .7); carve(p, q, Math.max(gw * .5, v.rad * .18), -v.D * (.25 + k * .3)); p = q; }
        pit(p, v.rad * .35, -v.D * 1.3); K.lake(p, v.rad * .3); },
      sinkhole: v => pit(v.e, Math.max(2.5, v.rad * .3), -v.D * 2.2),
      delta: v => { const a = r(0, P2); for (let k = -1; k <= 1; k++) { const e = at(v.e, a + k * .55, v.rad * 1.25); carve(v.e, e, Math.max(1.2, v.rad * .12), -v.D * .35, 0);
        if (k < 1) dome(at(v.e, a + (k + .5) * .55, v.rad * .8), v.rad * .2, Math.max(.8, hH * .4)); } }};
    // ---- hill links (each is a whole group of hills)
    const H = {
      cluster: c => { const n = 3 + (rnd() * 3 | 0); for (let k = 0; k < n; k++) dome(k ? at(c, r(0, P2), hR * r(.5, 1.2)) : c, hR * r(.55, .9), hH * r(.6, 1.1)); },
      chain: c => { let p = c, a = r(0, P2); for (let k = 0; k < 4 + (rnd() * 3 | 0); k++) { dome(p, hR * r(.6, .85), hH * r(.6, 1.1)); a += r(-.4, .4); p = at(p, a, hR * r(.8, 1.1)); } },
      skirt: c => { const m = near(K.mC, c); if (!m) return H.cluster(c); const a0 = r(0, P2); for (let k = 0; k < 4; k++) dome(at(m.c, a0 + r(-.5, .5) + k * .5, m.rad * r(.95, 1.2)), hR * r(.6, .9), hH * r(.8, 1.2)); },
      bank: c => { const v = near(K.vC, c); if (!v) return H.chain(c); const s = side(v.c, v.e), sg = rnd() < .5 ? -1 : 1; if (s.lengthSq() < .5) return H.chain(c);
        for (let k = 0; k < 4; k++) dome(off(v.c.clone().lerp(v.e, k / 3).normalize(), s, sg * (v.rad + hR * .6)), hR * r(.55, .8), hH * r(.7, 1)); },
      stair: c => { const m = near(K.mC, c); const tgt = m ? m.c : at(c, r(0, P2), hR * 4); for (let k = 0; k < 4; k++) dome(toward(c, tgt, hR * k * .9), hR * r(.55, .7), hH * (.5 + k * .35)); },
      amphitheatre: c => { const rr = hR * 1.7, n = 7; for (let k = 0; k < n; k++) if (k !== 0) dome(at(c, k / n * P2, rr), hR * .55, hH * r(.8, 1.1)); K.add(c, rr * .8, -hH * .45, 1); },
      twin_domes: c => { const c2 = at(c, r(0, P2), hR * 1.3); dome(c, hR * .8, hH); dome(c2, hR * .75, hH * r(.8, 1)); ridge(c, c2, hR * .35, hH * .35); },
      flat_hill: c => { dome(c, hR * 1.2, hH * 1.6); pit(c, hR * .6, hH * 1.05); },
      bowl: c => { dome(c, hR, hH * 1.3); pit(c, hR * .32, hH * .65); K.lake(c, hR * .3); },
      islets: c => { K.add(c, hR * 1.5, -hH * .9, 1); K.lake(c, hR * 1.3); for (let k = 0; k < 2 + (rnd() * 2 | 0); k++) dome(at(c, r(0, P2), hR * r(0, .7)), hR * r(.25, .4), hH * r(.7, 1)); },
      drumlins: c => { const a = r(0, P2); for (let k = 0; k < 4 + (rnd() * 2 | 0); k++) { const p = at(c, r(0, P2), hR * r(0, 2.2)); for (let j = -1; j <= 1; j++) K.add(at(p, a, j * hR * .45), hR * .55, hH * .45 * (j ? .7 : 1), 1); } },
      arena_rim: () => { const d = Math.max(K.flat + hR * .7, 10), a0 = r(0, P2), N0 = new THREE.Vector3(0, 1, 0); for (let k = 0; k < 4; k++) dome(at(N0, a0 + k * .45, d), hR * r(.6, .85), hH * r(.8, 1.2)); }};
    return {M, V, H}; }
  // one link at a painted spot (js/worldpaint.js): group 'mountain' x = {c, rad, H}, 'valley' {c, e, rad, D}, 'hill' c
  function one(K, group, id, x, ov) { const F = kit(K, ov)[group === 'mountain' ? 'M' : group === 'valley' ? 'V' : 'H']; if (!F[id]) return false; F[id](x); return true; }
  function compose(K) {
    const T = K.T, R = K.R, rnd = K.rnd;
    const st = STYLES[T.compose_style] && T.compose_style !== 'custom' ? STYLES[T.compose_style] : null;
    const mL = st ? st[1] : T.mountain_links || [], vL = st ? st[2] : T.valley_links || [], hL = st ? st[3] : T.hill_links || [];
    const pick = L => L[rnd() * L.length | 0], chance = Math.max(0, Math.min(100, T.link_pct == null ? 70 : T.link_pct)) / 100;
    const each = Math.max(1, Math.min(3, Math.round(T.links_each || 1)));
    const {M, V, H} = kit(K), hR = Math.max(3, T.hill_size_m || 10);
    const used = {mountain: {}, valley: {}, hill: {}}, note = (g, id) => { used[g][id] = (used[g][id] || 0) + 1; };
    const apply = (L, F, g, x) => { for (let k = 0; k < each; k++) { const id = pick(L); if (!F[id]) continue; F[id](x); note(g, id); } };
    // links are sized from the mountain, but never bigger than a fair share of the planet (a great mountain stays the
    // star; what grows round it stays in proportion)
    if (mL.length) for (const m of K.mC.slice()) if (rnd() < chance) { const rad = Math.min(m.rad, R * .4); apply(mL, M, 'mountain', {c: m.c, rad, H: Math.min(m.H, rad * .55), src: m}); }
    if (vL.length) for (const v of K.vC.slice()) if (rnd() < chance) apply(vL, V, 'valley', v);
    if (hL.length) for (let i = 0; i < Math.round(T.hill_groups == null ? 4 : T.hill_groups); i++) { const c = K.spot(hR * 1.5); if (!c) continue; apply(hL, H, 'hill', c); }
    return used;
  }

  /* zones: what the land is like at u (needs the world's ground height) */
  function zone(w, u) {
    const h = w.hU(u); if (w.wetU && w.wetU(u)) return 'water';
    let hi = -Infinity, lo = Infinity; for (const q of w._ring(u, 6, 6)) { const g = w.hU(q); if (g > hi) hi = g; if (g < lo) lo = g; }
    if (w.waterOn && w._ring(u, 4, 4).some(q => w.wetU(q))) return 'shore';
    if (h > w.tMax * .55) return 'peak';
    if (h < -1.2) return 'floor';
    if (hi > h + 2.5) return 'foot';
    if (h > 2.5) return 'high';
    return 'plain'; }
  // how much each kind of thing wants each zone (0 = never, 1 = always)
  const WANT = {
    tree:     {plain: .5, foot: 1, floor: .9, shore: 1, high: .6, peak: .07},
    grass:    {plain: 1, foot: 1, floor: 1, shore: 1, high: .75, peak: .25},
    stones:   {plain: .3, foot: 1, floor: .9, shore: .6, high: .7, peak: .9},
    crystal:  {plain: .15, foot: .4, floor: 1, shore: .3, high: .6, peak: 1},
    building: {plain: 1, foot: .6, floor: .25, shore: .6, high: .35, peak: .05},
    pillar:   {plain: .55, foot: 1, floor: .6, shore: .5, high: .8, peak: .5},
    prop:     {plain: 1, foot: .8, floor: .5, shore: .8, high: .5, peak: .1},
    column:   {plain: .8, foot: .8, floor: .6, shore: .5, high: .8, peak: .6}};
  function want(kind, z) { const t = WANT[kind]; return t && z in t ? t[z] : 1; }
  return {MOUNTAIN, VALLEY, HILL, STYLES, compose, one, zone, want, WANT};
})();
if (typeof window !== 'undefined') window.Landscape = Landscape;

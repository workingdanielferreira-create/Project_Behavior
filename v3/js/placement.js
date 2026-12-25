'use strict';
/* Purposeful placement (Daniel 2026-12-25: "use the assets sparingly, not just spam it all over the place, but actually
   have rationale behind it"). World Studio 3D section "placement"; off = the old uniform scatter, exactly as before.

   How it works (world3d.js calls plan() after the terrain / water / regions are laid, before anything is placed):
   1. READ THE LAND. A probe grid (Fibonacci sphere, ~6 m apart, capped; each read only when first tried) records each spot's zone (Landscape.zone: peak /
      high / cliff foot / plain / valley floor / shore / water) and whether it is steep.
   2. SITES. Every tree, rock, crystal, column, prop and building comes from a SITE that has a REASON, a capacity and a
      layout. Sites are picked from probes by zone weights (ZONES) x the world's ecotope (ECO: per ground look and kit
      theme), keep `site_gap_m` of open land from other sites (except pairs that belong together: AFFINE), stay off the
      start clearing (except the arena cover) and off cave mouths. Reasons:
        forest   - grove centres (trees by shores, valley floors, mountain feet; few on peaks)
        edge     - single trees just outside a forest; shore = trees along water; copse = a small wood (where the
                   scattered trees outnumber what the forest edges and shores can hold); lone = a single tree on a hill or plain
        rockfall - loose boulders (a few stacks) fanned downhill from a cliff foot (a talus apron)
        outcrop  - a few pillars on high ground; arena = 2-3 small clusters of cover round the start, lanes between
        ruins    - old columns in a broken ring or row, often at a forest edge
        vein     - crystals in valley floors / gorges and on peaks
        hamlet   - buildings 2-4 together round a little square; yard = props round each building; camp = a few props
                   at a forest edge or a shore
      Inside a site, spots are blue-noise spaced (Poisson-style rejection against the site's own pieces), so no clumps.
   3. SPARING. `amount_pct` scales every per-1,000 m² number (forests keep their own density: fewer groves, still thick); a kind whose sites are full stops placing. Ground cover
      grows in patches (value noise) and stones only near rocks / cliffs, crystals near veins.
   4. CHECK. finish() measures the share of the planet more than 10 m from any solid thing (w.placeStats, shown in World
      Studio 3D's readout) and, with `show_sites` (studio only), draws a coloured ring per site.
   Everything is drawn from the world's own seeded random, so a seed gives the same world every time. */
const Placement = (function () {
  // zone weights per reason (0 = never there)
  const ZONES = {
    forest:   {shore: 1, floor: .9, foot: 1, plain: .45, high: .35, peak: .03},
    edge:     {shore: 1, floor: 1, foot: 1, plain: .8, high: .6, peak: .1},
    copse:    {shore: .9, floor: 1, foot: 1, plain: .6, high: .45, peak: .05},
    shore:    {shore: 1},
    lone:     {high: 1, plain: .55, foot: .3, peak: .15},
    rockfall: {foot: 1, floor: .25, high: .1},
    outcrop:  {high: 1, peak: .7, foot: .5, plain: .35},
    ruins:    {plain: .8, high: 1, foot: .4, floor: .3},
    vein:     {floor: 1, peak: 1, foot: .35, high: .3, plain: .06},
    hamlet:   {plain: 1, shore: .7, foot: .3, high: .25},
    camp:     {shore: 1, plain: .7, foot: .6, floor: .4}};
  // ecotopes: how much each reason belongs to a world, by ground look and by kit theme (multiplied)
  const ECO = {
    meadow: {}, dusk: {},
    moon:    {forest: .1, edge: .1, shore: .2, lone: .4, vein: 1.6, rockfall: 1.3, outcrop: 1.3},
    crystal: {forest: .5, vein: 2, outcrop: 1.2},
    lava:    {forest: .2, edge: .3, shore: .2, lone: .6, vein: 1.4, rockfall: 1.4, outcrop: 1.3},
    ice:     {forest: .6, lone: .8, vein: 1.3, rockfall: 1.2},
    desert:  {forest: .15, edge: .3, shore: 1.6, lone: 1, rockfall: 1.2, outcrop: 1.3, ruins: 1.3},
    city: {forest: .3, hamlet: 1.5, camp: .6}, metropolis: {forest: .3, hamlet: 1.5, camp: .6}, scifi: {forest: .1, hamlet: 1.5},
    nature: {forest: 1.3}, jungle: {forest: 1.4, shore: 1.3}, garden: {forest: 1.2}, dunes: {forest: .15, shore: 1.6, outcrop: 1.3}, village: {hamlet: 1.3}};
  // pairs of reasons that belong together (no open-land gap between them)
  const AFFINE = {edge: ['forest'], copse: ['forest', 'edge', 'shore'], shore: ['forest', 'edge'], ruins: ['forest', 'edge'], camp: ['forest', 'edge', 'shore'], yard: ['hamlet'], rockfall: ['outcrop', 'vein']};
  // which reasons feed which kind of thing, with the share of that kind each gets
  const KINDS = {
    pillar:  [['arena', 0], ['rockfall', .55], ['outcrop', .45]],
    tree:    [['edge', 0], ['shore', 0], ['copse', 0], ['lone', 0]],   // split by plan(): lone, then edge / shore, the rest copses
    crystal: [['vein', 1]],
    column:  [['ruins', 1]],
    prop:    [['yard', 0], ['camp', 1]],
    building: [['hamlet', 1]]};
  const CAP = {copse: [5, 10], rockfall: [3, 6], outcrop: [2, 4], arena: [1, 3], edge: [2, 4], shore: [2, 5], lone: [1, 1], ruins: [4, 7], vein: [3, 5], hamlet: [2, 4], yard: [2, 4], camp: [3, 5]};
  const RAD = {copse: [6, 10], rockfall: [6, 10], outcrop: [4, 7], arena: [2.5, 4], edge: [3, 5], shore: [4, 7], lone: [.5, .5], ruins: [4, 6.5], vein: [2.5, 4.5], hamlet: [9, 14], yard: [1, 1], camp: [2.5, 4]};
  const COLORS = {forest: 0x3ccf6a, edge: 0x9be86b, copse: 0x6fd8a0, shore: 0x4fc3ff, lone: 0xd8ff7a, rockfall: 0xc98a4a, outcrop: 0xe0b070, arena: 0xff4f6a,
    ruins: 0xc7b8ff, vein: 0xff7af0, hamlet: 0xffd34f, yard: 0xffb14f, camp: 0xff8a3d};
  const LABEL = {forest: 'forest', edge: 'forest edge', copse: 'copse', shore: 'shore', lone: 'lone tree', rockfall: 'rockfall', outcrop: 'outcrop', arena: 'arena cover',
    ruins: 'ruins', vein: 'crystal vein', hamlet: 'hamlet', yard: 'yard', camp: 'camp'};

  const V = () => new THREE.Vector3();
  const frame = c => { const t1 = V().set(Math.abs(c.y) < .9 ? 0 : 1, Math.abs(c.y) < .9 ? 1 : 0, 0).cross(c).normalize(); return [t1, V().crossVectors(c, t1)]; };
  // the point d m from c over the ground, heading a (radians in c's own frame)
  function at(w, c, a, d) { const [e1, e2] = frame(c), t = e1.multiplyScalar(Math.cos(a)).addScaledVector(e2, Math.sin(a)), th = d / w.R;
    return c.clone().multiplyScalar(Math.cos(th)).addScaledVector(t, Math.sin(th)).normalize(); }
  const dist = (w, a, b) => a.angleTo(b) * w.R;
  // seeded value noise on the sphere (ground cover patches)
  function noise(seed, x, y, z) {
    const h = (i, j, k) => { let n = (i * 374761393 + j * 668265263 + k * 1274126177 + seed * 69069) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967295; };
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), fx = x - xi, fy = y - yi, fz = z - zi, s = t => t * t * (3 - 2 * t), u = s(fx), v = s(fy), q = s(fz);
    const L = (a, b, t) => a + (b - a) * t;
    return L(L(L(h(xi, yi, zi), h(xi + 1, yi, zi), u), L(h(xi, yi + 1, zi), h(xi + 1, yi + 1, zi), u), v),
      L(L(h(xi, yi, zi + 1), h(xi + 1, yi, zi + 1), u), L(h(xi, yi + 1, zi + 1), h(xi + 1, yi + 1, zi + 1), u), v), q); }

  function on(w) { const P = w.cfg.placement; return !!(P && P.enabled && w.cfg.planet.enabled); }
  function eco(w, reason) { const a = ECO[w.lookName] || {}, b = (w.kitsOn && ECO[w.theme]) || {}; return (reason in a ? a[reason] : 1) * (reason in b ? b[reason] : 1); }

  /* ---------------------------------------------------------------- plan: read the land, lay out every site */
  function plan(w) {
    if (!on(w)) return null; const P = w.cfg.placement;
    const n = Math.max(300, Math.min(3000, Math.round(w.area / 40))), probes = [], ga = Math.PI * (3 - Math.sqrt(5));
    // the land at u: Landscape.zone's thresholds, read from 4 neighbours instead of 6 (+4) to keep the plan cheap
    const zoneOf = u => { if (w.wetU(u)) return 'water'; if (!w.terrOn) return 'plain'; const h = w.hU(u), ring = w._ring(u, 6, 4); let hi = -Infinity;
      for (const q of ring) hi = Math.max(hi, w.hU(q)); if (w.waterOn && w._ring(u, 4, 4).some(q => w.wetU(q))) return 'shore';
      if (h > w.tMax * .55) return 'peak'; if (h < -1.2) return 'floor'; if (hi > h + 2.5) return 'foot'; if (h > 2.5) return 'high'; return 'plain'; };
    for (let i = 0; i < n; i++) { const y = 1 - 2 * (i + .5) / n, s = Math.sqrt(1 - y * y), a = i * ga, u = V().set(Math.cos(a) * s, y, Math.sin(a) * s);
      probes.push({u, z: null, steep: null}); }   // zone / steep: read only when a probe is first tried as a site centre
    const pl = {probes, zoneOf, sites: [], byReason: {}, cur: {}, amount: Math.max(0, P.amount_pct) / 100, seed: (w.seed * 31 + 17) | 0, startClear: w.cfg.planet.start_clear_m};
    pl.mouths = (w.regions || []).filter(g => g.mouth).map(g => g.mouth);
    w.place = pl;
    // forests first (their own count: Destructible scenery Groves), then everything that hangs off them
    const S = w.cfg.scenery, KT = w.kitTheme ? w.kitTheme() : null, treesOk = S.enabled && S.tree_kinds.length && !(KT && KT.noTrees);
    if (treesOk && S.forest) { const g = Math.round(Math.max(1, S.groves) * Math.min(1.5, eco(w, 'forest')));
      for (let i = 0; i < g; i++) { const rad = Math.max(1, S.grove_radius_m); addSite(w, 'forest', rad, 0) || addSite(w, 'forest', rad, 0, null, .4); } }
    // big places first (they need the most room), then the small ones fill in between
    const per = w.area / 1000;
    if (KT && KT.builds && w.cfg.kits.buildings > 0) split(w, 'building', Math.min(40, Math.round(w.cfg.kits.buildings)));
    if (S.enabled) split(w, 'column', Math.min(500, Math.round(S.columns * per * pl.amount)));
    if (w.cfg.pillars.enabled) { const tot = Math.min(400, Math.round(w.cfg.pillars.density * per * pl.amount));
      arena(w, Math.min(tot, Math.max(0, Math.round(P.arena_cover))));
      split(w, 'pillar', tot - pl.sites.filter(s => s.reason === 'arena').reduce((a, s) => a + s.cap, 0)); }
    if (S.enabled) {
      split(w, 'crystal', Math.min(500, Math.round(S.crystals * per * pl.amount)));
      if (treesOk) { const tot = Math.min(500, Math.round(S.trees * per * pl.amount));
        // lone trees stay rare (a few per planet whatever the number), forest edges hold ~6 per forest, shores a fifth,
        // the rest grow as copses: many trees make small woods, never an even sprinkle
        const lone = Math.min(Math.round(tot * Math.max(0, Math.min(100, P.lone_trees_pct)) / 100), Math.max(2, Math.round(w.area / 6000)));
        const rest = tot - lone, nf = (pl.byReason.forest || []).length, edge = Math.min(nf * 6, Math.round(rest * .45)), shore = w.waterOn ? Math.round(rest * .2 * eco(w, 'shore')) : 0;
        reasonSites(w, 'edge', edge); reasonSites(w, 'shore', shore); reasonSites(w, 'copse', Math.max(0, rest - edge - shore)); reasonSites(w, 'lone', lone * eco(w, 'lone')); } }
    pl.propTotal = KT && w.cfg.kits.props > 0 ? Math.min(500, Math.round(w.cfg.kits.props * per * pl.amount)) : 0;
    return pl; }

  // split `tot` pieces of a kind over its reasons (by share x ecotope), making sites to hold them
  function split(w, kind, tot, only) {
    if (tot <= 0) return; let L = KINDS[kind].filter(([r, s]) => s > 0 && (!only || only.includes(r)));
    const wsum = L.reduce((a, [r, s]) => a + s * eco(w, r), 0) || 1;
    for (const [r, s] of L) reasonSites(w, r, tot * s * eco(w, r) / wsum); }
  function reasonSites(w, reason, want) { want = Math.round(want); let left = want, guard = 0;
    while (left > 0 && guard++ < 200) { const [a, b] = CAP[reason], cap = Math.min(left, a + Math.floor(w.rnd() * (b - a + 1)));
      const [ra, rb] = RAD[reason], rad = w.r(ra, rb); const s = addSite(w, reason, rad, cap) || addSite(w, reason, rad, cap, null, .4); if (!s) break; left -= cap; } }

  // pick a centre for a new site: weighted pick among candidate probes (zone x open land), null = nowhere fits
  // (crowded planet: a second try with gapK < 1 lets the place sit closer to the others rather than not at all)
  function addSite(w, reason, rad, cap, fixed, gapK) {
    const pl = w.place, P = w.cfg.placement, Z = ZONES[reason] || {}, gap = Math.max(0, P.site_gap_m) * (gapK || 1), aff = AFFINE[reason] || [];
    let c = fixed || null;
    if (!c && reason === 'edge' && (pl.byReason.forest || []).length) {   // edge trees: a spot just outside a forest's rim
      const F = pl.byReason.forest; for (let k = 0; k < 12 && !c; k++) { const f = F[(w.rnd() * F.length) | 0], q = at(w, f.u, w.r(0, 6.28), f.rad + rad * .7);
        if (!w.wetU(q) && !pl.sites.some(s => s.reason !== 'forest' && dist(w, s.u, q) < s.rad + rad) && !pl.mouths.some(m => dist(w, m, q) < rad + 16) && w.regionOk('tree', q)) c = q; } }
    if (!c) { const cand = []; let tot = 0;
      for (let k = 0; k < 90; k++) { const p = pl.probes[(w.rnd() * pl.probes.length) | 0]; if (p.z == null) p.z = pl.zoneOf(p.u); const wz = Z[p.z] || 0; if (!wz) continue; if (reason !== 'rockfall') { if (p.steep == null) p.steep = w.terrOn && w.steepU(p.u, 1.2); if (p.steep) continue; }
        if (Math.acos(Math.min(1, p.u.y)) * w.R < pl.startClear + rad + 2) continue;
        if (pl.mouths.some(m => dist(w, m, p.u) < rad + 16)) continue;   // keep the ground before a cave mouth open
        if (!w.regionOk(reason === 'hamlet' ? 'building' : reason === 'forest' ? 'grove' : 'thing', p.u)) continue;
        let ok = true, bonus = 1;
        for (const s of pl.sites) { const d = dist(w, s.u, p.u), near = aff.includes(s.reason);
          if (near) { if (d < s.rad + rad * .3) { ok = false; break; } if (d < s.rad + rad + gap) bonus = 3; continue; }   // hugs its partner, never inside it
          if (s.reason === reason && reason === 'forest' ? d < s.rad + rad + gap * 1.5 : d < s.rad + rad + gap) { ok = false; break; } }
        if (!ok) continue; if (aff.length && bonus === 1 && pl.sites.some(s => aff.includes(s.reason))) bonus = .35;   // partners exist but far: less likely
        const wt = wz * bonus; cand.push([p.u, wt]); tot += wt; }
      if (!cand.length) return null; let x = w.rnd() * tot; for (const [u, wt] of cand) { x -= wt; if (x <= 0) { c = u; break; } } if (!c) c = cand[cand.length - 1][0]; }
    const s = {reason, u: c.clone(), rad, cap, used: 0, pts: [], down: null};
    if (reason === 'rockfall') s.down = downhill(w, s.u);
    if (reason === 'ruins') s.row = w.rnd() < .35 ? w.r(0, Math.PI * 2) : null;   // a broken row, else a broken ring
    pl.sites.push(s); (pl.byReason[reason] = pl.byReason[reason] || []).push(s); return s; }
  // the way down from a cliff foot (heading in c's frame), so rock fans away from the wall
  function downhill(w, c) { if (!w.terrOn) return w.r(0, Math.PI * 2); let best = 0, bh = Infinity;
    for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2, h = w.hU(at(w, c, a, 5)); if (h < bh) { bh = h; best = a; } } return best; }
  // arena cover: 2-3 small clusters round the start ring, uneven angles and radii, lanes left between them
  function arena(w, n) { if (n <= 0) return; const pl = w.place, k = Math.min(n, n >= 5 ? 3 : n >= 2 ? 2 : 1), N0 = V().set(0, 1, 0), angs = [];
    for (let i = 0; i < k; i++) { let a = 0; for (let t = 0; t < 30; t++) { a = w.r(0, Math.PI * 2); if (angs.every(b => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) > 1.1)) break; } angs.push(a); }
    let left = n; angs.forEach((a, i) => { const cap = i === k - 1 ? left : Math.max(1, Math.round(n / k + w.r(-.6, .6))); left -= cap; if (cap <= 0) return;
      const d = pl.startClear + w.r(2.5, 9); addSite(w, 'arena', w.r(2.5, 3.5 + cap * .6), cap, at(w, N0, a, d)); }); }

  /* ---------------------------------------------------------------- spots */
  // how many of a kind world3d.js should try to place (placement on), null = not handled
  function count(w, kind) { const pl = w.place; if (!pl) return null;
    if (kind === 'prop') { yards(w); return (pl.byReason.yard || []).concat(pl.byReason.camp || []).reduce((a, s) => a + s.cap, 0); }
    if (!KINDS[kind]) return null; return KINDS[kind].reduce((a, [r]) => a + (pl.byReason[r] || []).reduce((b, s) => b + s.cap, 0), 0); }
  // props: 2-4 round each building, the rest in camps (made once, after the buildings stand)
  function yards(w) { const pl = w.place; if (pl.yardsDone) return; pl.yardsDone = true; let left = pl.propTotal;
    for (const it of w.items) { if (it.kind !== 'building' || left <= 0) continue; const r = Math.max(...it.cols.map(c => dist(w, it.u, c.u) + c.r), 3);
      const cap = Math.min(left, 2 + Math.floor(w.rnd() * 3)); const s = {reason: 'yard', u: it.u.clone(), rad: r + 3, inner: r + .8, cap, used: 0, pts: []};
      pl.sites.push(s); (pl.byReason.yard = pl.byReason.yard || []).push(s); left -= cap; }
    // camps: at most one per ~12,000 m² of planet (a tiny planet gets 3); props beyond that are simply not placed
    if (left > 0) reasonSites(w, 'camp', Math.min(left, Math.max(1, Math.round(w.area / 12000)) * 4) * eco(w, 'camp')); }
  // pick the site for the next piece of a kind (kept in pl.cur until spot() uses it); null = all full
  function next(w, kind) { const pl = w.place; if (!pl || !KINDS[kind]) return null; if (pl.cur[kind]) return pl.cur[kind];
    const open = KINDS[kind].flatMap(([r]) => pl.byReason[r] || []).filter(s => s.used < s.cap && !s.dead); if (!open.length) return null;
    const first = open.find(s => s.reason === 'arena'); const s = first || open[(w.rnd() * open.length) | 0]; pl.cur[kind] = s; return s; }
  // pillars: rockfall is mostly single loose boulders ('boulder') with a few stacks, outcrops / arena keep the normal stack chance
  function stack(w, chance) { const s = next(w, 'pillar'); if (!s) return w.rnd() * 100 < chance;
    return s.reason === 'rockfall' ? (w.rnd() < .75 ? 'boulder' : true) : s.reason === 'arena' ? w.rnd() < .5 : w.rnd() * 100 < chance; }
  // a free spot for a piece of radius rad: undefined = not handled (old scatter), null = no room (nothing placed)
  function spot(w, kind, rad) { const pl = w.place; if (!pl || !KINDS[kind]) return undefined;
    for (let tries = 0; tries < 3; tries++) { let s = next(w, kind); pl.cur[kind] = null;
      // a building that found no room in its hamlet starts a new small one (the number of buildings is the user's)
      if (!s && kind === 'building') { s = addSite(w, 'hamlet', w.r(9, 14), 2, null, .4); if (s) pl.cur[kind] = null; }
      if (!s) return null;
      const u = inSite(w, s, rad, kind); if (u) { s.used++; s.pts.push({u, r: rad}); return u; }
      s.miss = (s.miss || 0) + 1; if (s.miss >= (kind === 'building' ? 1 : 3)) s.dead = true; }   // no room left there
    return null; }
  function inSite(w, s, rad, kind) { const R = w.R, clear = w.cfg.planet.start_clear_m / R, sp = kind === 'building' ? 2.5 : kind === 'tree' ? .9 : .7;
    for (let k = 0; k < 40; k++) { let u;
      if (s.reason === 'lone') u = k ? at(w, s.u, w.r(0, 6.28), w.r(0, 2)) : s.u.clone();
      else if (s.reason === 'rockfall') { const a = s.down + w.r(-.9, .9), t = Math.pow(w.rnd(), .8); u = at(w, s.u, a, s.rad * t); }   // fan down the slope
      else if (s.reason === 'ruins') u = s.row != null ? at(w, s.u, s.row + (w.rnd() < .5 ? 0 : Math.PI), w.r(0, s.rad)) : at(w, s.u, w.r(0, 6.28), s.rad * w.r(.55, 1));
      else if (s.reason === 'hamlet') u = at(w, s.u, w.r(0, 6.28), s.rad * w.r(.45, 1));   // round a little open square
      else if (s.reason === 'yard') u = at(w, s.u, w.r(0, 6.28), w.r(s.inner + rad, s.rad + rad));
      else if (s.reason === 'shore') { u = at(w, s.u, w.r(0, 6.28), s.rad * Math.sqrt(w.rnd())); if (!nearWater(w, u)) continue; }
      else u = at(w, s.u, w.r(0, 6.28), s.rad * Math.sqrt(w.rnd()));
      if (s.reason !== 'arena' && Math.acos(Math.min(1, u.y)) < clear + rad / R) continue;
      if (s.pts.some(p => dist(w, p.u, u) < p.r + rad + sp)) continue;   // blue-noise spacing inside the site
      if (w.place.mouths.some(m => dist(w, m, u) < rad + 12)) continue;   // the ground before a cave mouth stays open
      if (w.solids.some(c => dist(w, c.u, u) < c.r + rad + .6)) continue; if (w.steepU(u, s.reason === 'rockfall' ? .4 : rad)) continue; if (w.wetU(u)) continue;   // scree may lie on the slope
      if (!w.regionOk(kind, u)) continue; return u; }
    return null; }
  function nearWater(w, u) { if (!w.waterOn) return false; for (const q of w._ring(u, 3.5, 6)) if (w.wetU(q)) return true; return false; }
  // forest centres for world3d.js _buildGroves (in plan order)
  function groves(w) { return w.place ? (w.place.byReason.forest || []).map(s => s.u) : null; }

  /* ---------------------------------------------------------------- ground cover in patches */
  function coverOk(w, kind, u) { const pl = w.place; if (!pl) return true; const P = w.cfg.placement, R = w.R;
    const near = (reasons, pad) => reasons.some(r => (pl.byReason[r] || []).some(s => dist(w, s.u, u) < s.rad + pad));
    if (kind === 'grass') { const k = Math.max(0, Math.min(100, P.cover_patch_pct)) / 100; if (!k) return true;
      let v = noise(pl.seed, u.x * R / 9, u.y * R / 9, u.z * R / 9) * .7 + noise(pl.seed + 7, u.x * R / 3, u.y * R / 3, u.z * R / 3) * .3;
      if (near(['forest', 'edge', 'shore', 'hamlet'], 4)) v += .25;
      return w.rnd() < Math.max(1 - k, Math.min(1, (v - .42) / .18)); }
    if (kind === 'stones') return near(['rockfall', 'outcrop', 'arena', 'ruins'], 4) || (w.terrOn && w.steepU(u, 2.5) ? w.rnd() < .5 : w.rnd() < .06);
    if (kind === 'crystal' || kind === 'crystals') return near(['vein'], 3) || w.rnd() < .04;
    return true; }

  /* ---------------------------------------------------------------- check: open land + site rings */
  function finish(w) { const pl = w.place; if (!pl) return; const R = w.R; let open = 0, land = 0;
    const solid = w.items.filter(it => it.cols.length || it.kind !== 'prop');
    for (const p of pl.probes) { if (p.z === 'water' || p.z == null && w.wetU(p.u)) continue; land++; if (!solid.some(it => dist(w, it.u, p.u) < 10)) open++; }
    const by = {}; pl.sites.forEach(s => { if (s.used || s.reason === 'forest') by[s.reason] = (by[s.reason] || 0) + 1; });
    w.placeStats = {open10: land ? open / land : 1, sites: by};
    if (w.studio && w.cfg.placement.show_sites) { const g = new THREE.Group(); g.name = 'pb_place_sites';
      for (const s of pl.sites) { if (!s.used && s.reason !== 'forest') continue; const pts = [];
        for (let k = 0; k <= 32; k++) { const q = at(w, s.u, k / 32 * Math.PI * 2, s.rad); pts.push(q.clone().multiplyScalar(R + w.hU(q) + .35)); }
        const geo = new THREE.BufferGeometry().setFromPoints(pts); w.geos.push(geo);
        g.add(new THREE.Line(geo, w.nbMat(new THREE.LineBasicMaterial({color: COLORS[s.reason] || 0xffffff, depthTest: false, transparent: true})))); }
      w.root.add(g); } }
  function legend() { return Object.keys(COLORS).map(r => [LABEL[r], COLORS[r]]); }
  return {plan, count, next, stack, spot, groves, coverOk, finish, legend, ZONES, ECO, KINDS, LABEL, COLORS};
})();
if (typeof window !== 'undefined') window.Placement = Placement;

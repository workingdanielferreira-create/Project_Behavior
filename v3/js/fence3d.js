'use strict';
/* Fence 3D (Daniel 2026-12-27): "create a fence painter. so that i can paint continuous connected fences and walls".

   The Asset painter's Fences & walls brushes (page half: js/assetpaint.js), shared by World Studio 3D and the game.
   Load it after js/worldpaint.js (worldpaint.js build() calls Fence3D.build, js/asseticons.js Fence3D.mesh).

   A drag lays ONE run: the dabs of a stroke are the line it follows (one every half metre), and the run is cut into
   pieces that meet end to end, so the fence never has gaps, whatever the drag did. Run shape (the brush):
     straight (default) - the wobble of the hand is taken out (Ramer-Douglas-Peucker): straight runs with clean corners
                          where the drag turned; each straight run is filled with whole pieces, stretched a little to fit
     curve              - follows the drag, pieces of equal length along it
   A stroke that starts or ends on another fence (any style, within the brush radius) joins onto its nearest post or
   piece, and one that ends on its own start closes the loop (the page snaps the dab: snap()).
   Every piece stands on the ground as it is: it is sheared so its foot follows the slope (posts and bricks stay upright),
   sunk into the ground on the low side, and left out where its middle is under water. Every piece is its own solid,
   breakable thing (fights knock single panels out) and things the generator put on the line make way.

   Styles (STYLES): hand-made ones (always there, no art needed, built to the exact length of each piece: picket, ranch,
   dry stone, brick garden wall, castle wall, hedge, iron railing, wire, concrete, log palisade) and the fence / wall
   models of the art kits (village, dungeon, ruins, slum, city, sci-fi), stretched to fit.
   Data: an ordinary paint dab per half metre, {a: 'fence:<style>', u, s (size %), z (seed), k (stroke), m: 1 = curve,
   y (turn, a click = one piece)}. */
const Fence3D = (function () {
const V3 = () => new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), WP = () => typeof WorldPaint !== 'undefined' ? WorldPaint : null;
const EK = () => typeof EnvKits !== 'undefined' ? EnvKits : null;
const GAP = .5;   // metres between the dabs of a stroke (js/assetpaint.js)

/* ---------------------------------------------------------------- the styles
   len = one piece (m), h = height, t = thickness, mat = what it breaks like, tough = 'wood' (Scenery HP) | 'stone'
   (Pillar HP) | 'fort' (twice that), wall = corners are filled (the pieces reach into each other) */
const STYLES = [
  {k: 'picket', label: 'Picket fence', note: 'A white garden fence of pointed pickets.', len: 2, h: 1.05, t: .12, mat: 'wood', tough: 'wood', col: 0xf0ece2, make: picket},
  {k: 'ranch', label: 'Post and rail fence', note: 'A ranch fence: thick posts, three rails.', len: 2.6, h: 1.25, t: .16, mat: 'wood', tough: 'wood', col: 0x8c6845, make: ranch},
  {k: 'drystone', label: 'Dry stone wall', note: 'Fieldstones stacked without mortar.', len: 2, h: .95, t: .7, mat: 'stone', tough: 'stone', col: 0x8d8a82, wall: true, make: drystone},
  {k: 'brick', label: 'Brick garden wall', note: 'Red brick with a stone coping and a pier at every panel.', len: 2.4, h: 1.4, t: .32, mat: 'brick', tough: 'stone', col: 0xa4553f, wall: true, make: brick},
  {k: 'castle', label: 'Castle wall', note: 'A thick battlemented stone wall with towers at its ends and corners.', len: 3, h: 4, t: 1.3, mat: 'stone', tough: 'fort', col: 0x9b978d, wall: true, make: castle},
  {k: 'hedge', label: 'Hedge', note: 'A clipped green hedge.', len: 2, h: 1.5, t: .9, mat: 'plant', tough: 'wood', col: 0x4f8a3a, wall: true, make: hedge},
  {k: 'iron', label: 'Iron railing', note: 'Black railings with spear tips.', len: 2, h: 1.6, t: .1, mat: 'metal', tough: 'stone', col: 0x2a2c33, make: iron},
  {k: 'wire', label: 'Wire fence', note: 'Round posts and four strands of wire.', len: 3, h: 1.4, t: .1, mat: 'metal', tough: 'wood', col: 0x8d9299, make: wire},
  {k: 'concrete', label: 'Concrete wall', note: 'Tall precast concrete panels.', len: 3, h: 2.6, t: .24, mat: 'concrete', tough: 'stone', col: 0xb7b3aa, wall: true, make: concrete},
  {k: 'palisade', label: 'Log palisade', note: 'Sharpened logs lashed together.', len: 2, h: 2.6, t: .32, mat: 'wood', tough: 'stone', col: 0x6e4e30, wall: true, make: palisade},
  // the fence / wall models of the art kits ([kit, name] variants, picked per piece)
  {k: 'kit_wood', label: 'Wooden fence (village)', note: 'The Medieval Village wooden fence.', kit: 'village', parts: ['Prop_WoodenFence_Single', 'Prop_WoodenFence_Extension1', 'Prop_WoodenFence_Extension2'], mat: 'wood', tough: 'wood'},
  {k: 'kit_metal', label: 'Metal fence (village)', note: 'The Medieval Village tall metal fence.', kit: 'village', parts: ['Prop_MetalFence_Simple'], mat: 'metal', tough: 'stone'},
  {k: 'kit_ornate', label: 'Ornate metal fence (village)', note: 'The Medieval Village ornate fence.', kit: 'village', parts: ['Prop_MetalFence_Ornament'], mat: 'metal', tough: 'stone'},
  {k: 'kit_plaster', label: 'Plaster wall (village)', note: 'A whole storey of the village houses\' plaster wall.', kit: 'village', parts: ['Wall_Plaster_Straight'], mat: 'stone', tough: 'stone', wall: true},
  {k: 'kit_timber', label: 'Timber-frame wall (village)', note: 'Plaster between dark beams.', kit: 'village', parts: ['Wall_Plaster_WoodGrid'], mat: 'wood', tough: 'stone', wall: true},
  {k: 'kit_vbrick', label: 'Old brick wall (village)', note: 'The village houses\' uneven brick wall.', kit: 'village', parts: ['Wall_UnevenBrick_Straight'], mat: 'brick', tough: 'stone', wall: true},
  {k: 'kit_dfence', label: 'Stone fence (dungeon)', note: 'Low stone posts and rails from the Modular Dungeon.', kit: 'ruins', parts: ['Fence_Straight_Modular'], mat: 'stone', tough: 'stone', wall: true},
  {k: 'kit_dwall', label: 'Dungeon wall', note: 'The Modular Dungeon\'s stone block wall.', kit: 'ruins', parts: ['Wall_Modular'], mat: 'stone', tough: 'stone', wall: true},
  {k: 'kit_ruin', label: 'Ruined wall', note: 'Old ruin wall: whole, broken, holed and overgrown panels mixed.', kit: 'ruins2', parts: ['Wall', 'Wall', 'Wall_Broken', 'Wall_Hole', 'Wall_Overgrown'], mat: 'stone', tough: 'stone', wall: true},
  {k: 'kit_lowruin', label: 'Low ruined wall', note: 'A broken knee-high ruin wall.', kit: 'ruins2', parts: ['Wall_Double_Broken'], mat: 'stone', tough: 'stone', wall: true},
  {k: 'kit_rail', label: 'Stone balustrade (ruins)', note: 'The ruins\' low stone railing.', kit: 'ruins2', parts: ['Rail_Straight'], mat: 'stone', tough: 'stone'},
  {k: 'kit_tin', label: 'Tin fence (slum)', note: 'Corrugated tin sheets.', kit: 'slum', parts: ['Fence'], mat: 'metal', tough: 'wood'},
  {k: 'kit_barricade', label: 'Striped barricade (slum)', note: 'A red and white road barricade.', kit: 'slum', parts: ['Barricade'], mat: 'metal', tough: 'wood'},
  {k: 'kit_barrier', label: 'Concrete road barrier (city)', note: 'Jersey barriers end to end.', kit: 'metro', parts: ['Barrier'], mat: 'concrete', tough: 'stone', wall: true},
  {k: 'kit_scifi', label: 'Sci-fi railing', note: 'The sci-fi kit\'s metal railing.', kit: 'scifi', parts: ['Prop_Rail_4'], mat: 'metal', tough: 'stone'}];
const BY = Object.fromEntries(STYLES.map(s => [s.k, s]));
const ASSETS = STYLES.map(S => ({id: 'fence:' + S.k, label: S.label, group: 'Fences & walls', kind: 'fence', style: S.k, r: 1.5, kits: S.kit ? [S.kit] : undefined,
  note: S.note + (S.kit ? ' From the ' + S.kit + ' art kit.' : '') + ' Drag = one joined run (straight runs with corners, or Follow the drag); start or end on another fence to join it, end on the start to close it.'}));
if (typeof window !== 'undefined') (window.PAINT_EXTRA = window.PAINT_EXTRA || []).push(...ASSETS);
const styleOf = a => { const m = /^fence:(.+)$/.exec(a || ''); return m ? BY[m[1]] : null; };

/* ---------------------------------------------------------------- hand-made pieces
   Each maker builds one piece in its own frame: x along the run from c.x0 to c.x1 (c.L = x1 - x0), y up from the ground,
   z across. c = {x0, x1, L, s (size), q (random), first, last (a run's ends), ca, cb (turn at the start / end, deg)} */
function parts() { const by = new Map(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler();
  const put = (col, geo, x, y, z, sx, sy, sz, rx, ry, rz) => { M.compose(new THREE.Vector3(x, y, z), Q.setFromEuler(E.set(rx || 0, ry || 0, rz || 0)), new THREE.Vector3(sx, sy, sz)); geo.applyMatrix4(M);
    const g = geo.index ? geo.toNonIndexed() : geo; if (g !== geo) geo.dispose(); if (!by.has(col)) by.set(col, []); by.get(col).push(g); };
  return {
    box(col, x0, x1, y0, y1, z0, z1, ry, rz) { put(col, new THREE.BoxGeometry(1, 1, 1), (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, Math.max(.005, x1 - x0), Math.max(.005, y1 - y0), Math.max(.005, z1 - z0), 0, ry, rz); },
    geo(col, geo, x, y, z, sx, sy, sz, rx, ry, rz) { put(col, geo, x, y, z, sx, sy == null ? sx : sy, sz == null ? sx : sz, rx, ry, rz); },
    // merged: one geometry per colour, in the piece's frame
    done() { const out = []; for (const [col, L] of by) { let n = 0; L.forEach(g => n += g.attributes.position.count); const P = new Float32Array(n * 3), N = new Float32Array(n * 3); let o = 0;
        L.forEach(g => { P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count; g.dispose(); });
        const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(N, 3)); out.push({col, geo}); }
      return out; }}; }
const steps = (x0, x1, gap) => { const n = Math.max(1, Math.round((x1 - x0) / gap)), out = []; for (let i = 0; i < n; i++) out.push(x0 + (i + .5) * (x1 - x0) / n); return out; };
const shade = (c, q, k) => new THREE.Color(c).offsetHSL(0, 0, (q() - .5) * (k || .08)).getHex();
function picket(c) { const P = parts(), s = c.s, W = 0xf0ece2, H = 1.05 * s;
  const post = x => { P.box(W, x - .05 * s, x + .05 * s, -.2, H + .1 * s, -.05 * s, .05 * s); P.box(W, x - .065 * s, x + .065 * s, H + .1 * s, H + .14 * s, -.065 * s, .065 * s); };
  post(c.x0); if (c.last) post(c.x1);
  for (const y of [.3, .78]) P.box(W, c.x0, c.x1, y * s, y * s + .08 * s, .03 * s, .065 * s);
  for (const x of steps(c.x0 + .08 * s, c.x1 - .08 * s, .15 * s)) { const h = H - .1 * s + (c.q() - .5) * .03 * s; P.box(W, x - .038 * s, x + .038 * s, -.1, h, .065 * s, .085 * s);
    P.geo(W, new THREE.ConeGeometry(.054, .11, 4), x, h + .055 * s, .075 * s, s, s, s * .37, 0, Math.PI / 4); }
  return P.done(); }
function ranch(c) { const P = parts(), s = c.s, pc = 0x6f5236;
  const post = x => P.box(shade(pc, c.q), x - .07 * s, x + .07 * s, -.25, 1.25 * s, -.07 * s, .07 * s); post(c.x0); if (c.last) post(c.x1);
  for (const y of [.35, .7, 1.05]) { const sag = (c.q() - .5) * .04 * s; P.box(shade(0x8c6845, c.q), c.x0, c.x1, y * s + sag, (y + .11) * s + sag, .07 * s, .13 * s); }
  return P.done(); }
function drystone(c) { const P = parts(), s = c.s, T = .7 * s, cols = [0x8d8a82, 0x9e9a90, 0x7c7a74, 0x948f84], rows = [.32, .3, .26];
  let y = -.08; rows.forEach((rh, r) => { const t = T * (1 - r * .13), h = rh * s; let x = c.x0 - (r % 2 ? .1 : .2) * s;
    while (x < c.x1) { const w = (.38 + c.q() * .22) * s, x1 = Math.min(c.x1 + .05 * s, x + w); if (x1 - x > .08 * s)
        P.geo(cols[c.q() * cols.length | 0], new THREE.DodecahedronGeometry(.5, 0), (x + x1) / 2, y + h / 2, (c.q() - .5) * .05 * s, (x1 - x) * 1.12, h * 1.2, t, 0, c.q() * 6.28 * .1, (c.q() - .5) * .2);
      x = x1; } y += h * .92; });
  // a row of upright coping stones on top
  for (const x of steps(c.x0, c.x1, .24 * s)) P.geo(cols[c.q() * cols.length | 0], new THREE.DodecahedronGeometry(.5, 0), x, y + .12 * s, 0, .2 * s, .3 * s, T * .62, 0, 0, (c.q() - .5) * .35);
  return P.done(); }
function brick(c) { const P = parts(), s = c.s, H = 1.4 * s, t = .32 * s, B = 0xa4553f, Cp = 0xbdb5a6;
  P.box(B, c.x0, c.x1, -.15, H, -t / 2, t / 2); P.box(Cp, c.x0, c.x1, H, H + .08 * s, -t / 2 - .04 * s, t / 2 + .04 * s);
  const pier = x => { P.box(shade(B, c.q, .05), x - .22 * s, x + .22 * s, -.15, H + .16 * s, -t / 2 - .07 * s, t / 2 + .07 * s); P.box(Cp, x - .27 * s, x + .27 * s, H + .16 * s, H + .26 * s, -t / 2 - .12 * s, t / 2 + .12 * s); };
  pier(c.x0 + (c.ea || 0)); if (c.last) pier(c.x1 - (c.eb || 0));
  return P.done(); }
function castle(c) { const P = parts(), s = c.s, H = 4 * s, t = 1.3 * s, St = 0x9b978d;
  P.box(St, c.x0, c.x1, -.3, H, -t / 2, t / 2); P.box(0x8a867d, c.x0, c.x1, -.3, .5 * s, -t / 2 - .12 * s, t / 2 + .12 * s);   // plinth
  for (const x of steps(c.x0 + .3 * s, c.x1 - .3 * s, .95 * s)) for (const z of [-1, 1]) P.box(shade(St, c.q, .06), x - .27 * s, x + .27 * s, H, H + .7 * s, z > 0 ? t / 2 - .3 * s : -t / 2, z > 0 ? t / 2 : -t / 2 + .3 * s);
  const tower = x => { const w = 1.05 * t; P.box(shade(St, c.q, .05), x - w, x + w, -.3, H + 1.1 * s, -w, w); P.box(0x8a867d, x - w - .1 * s, x + w + .1 * s, H + 1.1 * s, H + 1.3 * s, -w - .1 * s, w + .1 * s);
    for (let i = 0; i < 4; i++) for (const k of [-.6, .6]) { const a = i * Math.PI / 2, ox = Math.cos(a) * (w - .15 * s) - Math.sin(a) * k * w, oz = Math.sin(a) * (w - .15 * s) + Math.cos(a) * k * w; P.box(St, x + ox - .25 * s, x + ox + .25 * s, H + 1.3 * s, H + 2 * s, oz - .25 * s, oz + .25 * s); } };
  if (c.first || c.ca > 25) tower(c.x0 + (c.ea || 0)); if (c.last) tower(c.x1 - (c.eb || 0));
  return P.done(); }
function hedge(c) { const P = parts(), s = c.s, H = 1.5 * s, t = .9 * s, G = [0x4f8a3a, 0x5c9a44, 0x467d34];
  P.box(0x3f7330, c.x0, c.x1, -.1, H * .9, -t * .42, t * .42);
  for (const x of steps(c.x0, c.x1, .7 * s)) P.geo(G[c.q() * 3 | 0], new THREE.IcosahedronGeometry(.5, 1), x + (c.q() - .5) * .1 * s, H * .5, (c.q() - .5) * .06 * s, .95 * s * (.9 + c.q() * .2), H * (1 + c.q() * .08), t * (.98 + c.q() * .06));
  return P.done(); }
function iron(c) { const P = parts(), s = c.s, H = 1.6 * s, K = 0x2a2c33;
  const post = x => { P.box(K, x - .045 * s, x + .045 * s, -.25, H + .08 * s, -.045 * s, .045 * s); P.geo(K, new THREE.SphereGeometry(.5, 8, 6), x, H + .13 * s, 0, .13 * s); };
  post(c.x0); if (c.last) post(c.x1);
  for (const y of [.14, H / s - .14]) P.box(K, c.x0, c.x1, y * s, y * s + .04 * s, -.02 * s, .02 * s);
  for (const x of steps(c.x0 + .08 * s, c.x1 - .08 * s, .13 * s)) { P.box(K, x - .011 * s, x + .011 * s, -.05, H - .02 * s, -.011 * s, .011 * s); P.geo(K, new THREE.ConeGeometry(.5, 1, 4), x, H + .03 * s, 0, .05 * s, .12 * s, .05 * s, 0, Math.PI / 4); }
  return P.done(); }
function wire(c) { const P = parts(), s = c.s, H = 1.4 * s, pc = 0x8d9299, Wc = 0x6c7077;
  const post = x => { P.geo(pc, new THREE.CylinderGeometry(.5, .5, 1, 8), x, (H - .3) / 2 + .02 * s, 0, .09 * s, H + .3 + .06 * s, .09 * s); P.geo(pc, new THREE.CylinderGeometry(.5, .5, 1, 8), x, H + .06 * s, 0, .11 * s, .04 * s, .11 * s); };
  post(c.x0); if (c.last) post(c.x1);
  for (const y of [.3, .62, .94, 1.26]) { const sag = .015 * s; P.box(Wc, c.x0, c.x1, y * s - sag, y * s - sag + .014 * s, .045 * s, .059 * s); }
  return P.done(); }
function concrete(c) { const P = parts(), s = c.s, H = 2.6 * s, t = .24 * s, Cc = 0xb7b3aa;
  P.box(Cc, c.x0, c.x1, -.2, H, -t / 2, t / 2); P.box(0xa8a49c, c.x0, c.x1, H, H + .07 * s, -t / 2 - .03 * s, t / 2 + .03 * s);
  P.box(0x8f8b84, c.x0 - .03 * s, c.x0 + .03 * s, -.2, H + .03 * s, -t / 2 - .015 * s, t / 2 + .015 * s);   // the seam between panels
  return P.done(); }
function palisade(c) { const P = parts(), s = c.s, H = 2.6 * s, B = [0x6e4e30, 0x7a5636, 0x634529];
  for (const x of steps(c.x0, c.x1, .29 * s)) { const r = (.13 + c.q() * .03) * s, h = H + (c.q() - .5) * .45 * s, col = B[c.q() * 3 | 0];
    P.geo(col, new THREE.CylinderGeometry(.5, .5, 1, 7), x, (h - .3) / 2, 0, 2 * r, h + .3, 2 * r); P.geo(col, new THREE.ConeGeometry(.5, 1, 7), x, h + .17 * s, 0, 2 * r, .34 * s, 2 * r); }
  for (const y of [.55, .7]) P.box(0x4e3822, c.x0, c.x1, H * y, H * y + .12 * s, .14 * s, .2 * s);
  return P.done(); }

/* ---------------------------------------------------------------- kit pieces */
const kitOk = S => !S.kit || (EK() && EK().state(S.kit) === 1);
// [{col: null, mat, geo}] of one kit piece, x along its long side, stretched to c.L (+ ink), or null
function kitPiece(w, S, c) { const K = EK(); const nm = S.parts[c.q() * S.parts.length | 0], p = K.part(S.kit, nm) || K.part(S.kit, S.parts[0]); if (!p) return null;
  const b = K.build(w, p, c.s, {tint: ((w.cfg.kits || {}).tint_pct || 0) / 100}), ext = b.w >= b.d ? b.w : b.d, wrap = new THREE.Group(), turn = new THREE.Group();
  turn.add(b.g); if (b.d > b.w) turn.rotation.y = Math.PI / 2; wrap.add(turn); wrap.scale.x = c.L / Math.max(.05, ext); wrap.position.x = (c.x0 + c.x1) / 2; wrap.position.y = -.04;
  wrap.updateMatrixWorld(true); const out = [], ink = K.inkFor(w);
  wrap.traverse(o => { if (!o.isMesh || o.material === ink) return; const g = o.geometry.clone().applyMatrix4(o.matrixWorld); out.push({mat: o.material, geo: g}); });
  return {list: out, h: b.h, t: Math.min(b.w, b.d), len: ext}; }
// the natural length of a piece (m, at size s)
function pieceLen(S, s) { if (!S.kit) return S.len * s; const K = EK(), p = K && K.part(S.kit, S.parts[0]); if (!p) return 2 * s;
  return Math.max(.3, Math.max(p.box.max.x - p.box.min.x, p.box.max.z - p.box.min.z) * s); }
function pieceSize(S, s) { if (!S.kit) return {h: S.h * s, t: S.t * s}; const p = EK().part(S.kit, S.parts[0]); if (!p) return {h: 1, t: .2};
  return {h: (p.box.max.y - p.box.min.y) * s, t: Math.min(p.box.max.x - p.box.min.x, p.box.max.z - p.box.min.z) * s}; }

/* ---------------------------------------------------------------- the runs of a dab list */
// fence strokes in painting order: [{S, D, k, di (first dab), z, s, curve, pts: [unit], y}]
function strokes(L) { const out = [], by = new Map();
  L.forEach((d, i) => { const S = styleOf(d.a); if (!S) return; const key = d.a + '|' + d.k; let st = by.get(key);
    if (!st || d.k == null) { st = {S, a: d.a, k: d.k, di: i, z: d.z || 1, s: Math.max(.2, (d.s || 100) / 100), curve: d.m === 1, y: d.y || 0, pts: []}; out.push(st); if (d.k != null) by.set(key, st); }
    st.pts.push(V3().fromArray(d.u).normalize()); st.last = i; });
  return out; }
// distance (m) of p from the chord a-b (unit vectors), R = planet radius
function offLine(p, a, b, R) { const ab = V3().subVectors(b, a), l = ab.lengthSq(); if (l < 1e-14) return p.distanceTo(a) * R; const t = Math.max(0, Math.min(1, V3().subVectors(p, a).dot(ab) / l)); return a.clone().addScaledVector(ab, t).distanceTo(p) * R; }
function rdp(P, tol, R) { if (P.length < 3) return P.slice(); const keep = new Uint8Array(P.length); keep[0] = keep[P.length - 1] = 1; const st = [[0, P.length - 1]];
  while (st.length) { const [i, j] = st.pop(); let m = -1, d = tol; for (let k = i + 1; k < j; k++) { const e = offLine(P[k], P[i], P[j], R); if (e > d) { d = e; m = k; } } if (m > 0) { keep[m] = 1; st.push([i, m], [m, j]); } }
  return P.filter((_, i) => keep[i]); }
const arc = (a, b, R) => a.angleTo(b) * R;
const lerpU = (a, b, t) => a.clone().lerp(b, t).normalize();
// along a polyline: n + 1 points at equal arc steps
function resample(P, n, R) { const segs = []; let tot = 0; for (let i = 1; i < P.length; i++) { const l = arc(P[i - 1], P[i], R); segs.push(l); tot += l; }
  const out = [P[0].clone()]; let i = 0, acc = 0; for (let k = 1; k < n; k++) { const want = tot * k / n; while (i < segs.length - 1 && acc + segs[i] < want) acc += segs[i++]; out.push(lerpU(P[i], P[i + 1], segs[i] > 1e-9 ? (want - acc) / segs[i] : 0)); }
  out.push(P[P.length - 1].clone()); return out; }
// the posts of one stroke (piece ends, in order), closed = ends on its own start
function layout(st, R) { const S = st.S, Lp = pieceLen(S, st.s); let P = st.pts.slice();
  if (P.length === 1) { const c = P[0], F = frame(c, st.y), h = Lp / 2 / R; return {posts: [c.clone().addScaledVector(F.x, -h).normalize(), c.clone().addScaledVector(F.x, h).normalize()], closed: false}; }
  const closed = P.length > 3 && arc(P[0], P[P.length - 1], R) < .05;
  let posts;
  if (st.curve) { let tot = 0; for (let i = 1; i < P.length; i++) tot += arc(P[i - 1], P[i], R); posts = resample(P, Math.max(1, Math.round(tot / Lp)), R); }
  else { const C = rdp(P, Math.max(.6, Lp * .3), R); posts = [C[0].clone()];
    for (let i = 1; i < C.length; i++) { const l = arc(C[i - 1], C[i], R), n = Math.max(1, Math.round(l / Lp)); for (let k = 1; k <= n; k++) posts.push(lerpU(C[i - 1], C[i], k / n)); } }
  if (closed) posts[posts.length - 1] = posts[0].clone();
  return {posts, closed}; }
// tangent frame at c: x along heading a (rad, round c's own frame) or toward dir
function frame(c, a, dir) { let x; if (dir) { x = dir.clone().addScaledVector(c, -dir.dot(c)); if (x.lengthSq() < 1e-14) dir = null; }
  if (!dir) { const t1 = new THREE.Vector3(Math.abs(c.y) < .9 ? 0 : 1, Math.abs(c.y) < .9 ? 1 : 0, 0).cross(c).normalize(), t2 = V3().crossVectors(c, t1); x = t1.multiplyScalar(Math.cos(a || 0)).addScaledVector(t2, Math.sin(a || 0)); }
  x.normalize(); return {x, y: c.clone(), z: V3().crossVectors(x, c).normalize()}; }
// the turn (deg) at post i between the piece before and after it
function turnAt(posts, i, closed) { const n = posts.length; let a = i - 1, b = i + 1; if (closed) { if (i === 0) a = n - 2; if (i === n - 1) b = 1; } if (a < 0 || b >= n) return 0;
  const c = posts[i], d1 = V3().subVectors(c, posts[a]), d2 = V3().subVectors(posts[b], c); d1.addScaledVector(c, -d1.dot(c)); d2.addScaledVector(c, -d2.dot(c)); if (d1.lengthSq() < 1e-16 || d2.lengthSq() < 1e-16) return 0;
  return d1.angleTo(d2) * 180 / Math.PI; }

/* ---------------------------------------------------------------- building */
// geometries joined into one (the originals are freed); cols = a colour each, written into the vertices
function join(list, cols) { const L = list.map(g => g.index ? g.toNonIndexed() : g), out = new THREE.BufferGeometry(); let n = 0; L.forEach(g => n += g.attributes.position.count);
  for (const k of Object.keys(L[0].attributes).filter(k => L.every(g => g.attributes[k]) && !(cols && k === 'color'))) { const a0 = L[0].attributes[k], s = a0.itemSize, A = new (a0.data || a0).array.constructor(n * s); let o = 0;
    for (const g of L) { const a = g.attributes[k]; for (let i = 0; i < a.count; i++, o += s) { A[o] = a.getX(i); if (s > 1) A[o + 1] = a.getY(i); if (s > 2) A[o + 2] = a.getZ(i); if (s > 3) A[o + 3] = a.getW(i); } }
    out.setAttribute(k, new THREE.BufferAttribute(A, s, a0.normalized)); }
  if (cols) { const C = new Float32Array(n * 3); let o = 0; L.forEach((g, j) => { const c = cols[j]; for (let i = 0; i < g.attributes.position.count; i++, o += 3) { C[o] = c.r; C[o + 1] = c.g; C[o + 2] = c.b; } }); out.setAttribute('color', new THREE.BufferAttribute(C, 3)); }
  out.computeBoundingBox(); out.computeBoundingSphere(); list.forEach((g, i) => { if (L[i] !== g) L[i].dispose(); g.dispose(); }); return out; }
// one piece between posts a and b: the mesh group standing on the ground (or flat), its frame and size
function piece(w, S, a, b, c, flat) { const R = w.R, m = lerpU(a, b, .5), F = frame(m, 0, V3().subVectors(b, a)), len = Math.max(.05, arc(a, b, R));
  // walls reach into their corners (no notch on the outside of a turn), half the thickness at most 1.5 x
  const ext = deg => S.wall && deg > 4 ? Math.min(1.5, Math.tan(Math.min(80, deg) / 2 * Math.PI / 180)) * c.t / 2 : 0, ea = ext(c.ca), eb = ext(c.cb);
  const cc = Object.assign({}, c, {x0: -len / 2 - ea, x1: len / 2 + eb, L: len + ea + eb, ea, eb}); let list;
  if (S.kit) { const k = kitPiece(w, S, cc); if (!k) return null; list = k.list; } else list = S.make(cc).map(x => ({mat: w.toon(x.col), geo: x.geo}));
  // the ground under it: the foot follows the slope (sheared, so posts stay upright), the planet's curve taken off
  const hm = flat ? 0 : w.hU(m), N = Math.max(2, Math.ceil(cc.L / .8)), hs = [];
  for (let i = 0; i <= N; i++) { const x = cc.x0 + cc.L * i / N, t = .5 + x / len; hs.push(flat ? 0 : w.hU(t < 0 || t > 1 ? m.clone().addScaledVector(F.x, x / R).normalize() : lerpU(a, b, t)) - hm); }
  const dy = x => { const f = Math.max(0, Math.min(N, (x - cc.x0) / cc.L * N)), i = Math.min(N - 1, f | 0), k = f - i; return hs[i] + (hs[i + 1] - hs[i]) * k - x * x / (2 * (R + hm)); };
  for (const p of list) { const P = p.geo.attributes.position; for (let i = 0; i < P.count; i++) P.setY(i, P.getY(i) + dy(P.getX(i))); P.needsUpdate = true; }
  // one mesh per section (one draw call), no hand-made outline hull: a hand-made section's colours go into its vertices,
  // a kit section is joined per material
  const g = new THREE.Group(), geos = [];
  if (!S.kit) { const geo = join(list.map(p => p.geo), list.map(p => p.mat.color)), mat = w.toon(0xffffff, {vertexColors: true}); mat.userData.pbKeepColors = true; g.add(new THREE.Mesh(geo, mat)); geos.push(geo); }
  else { const by = new Map(); for (const p of list) (by.get(p.mat) || by.set(p.mat, []).get(p.mat)).push(p.geo);
    for (const [mat, L] of by) { const geo = L.length > 1 ? join(L) : L[0]; g.add(new THREE.Mesh(geo, mat)); geos.push(geo); } }
  // the low side across it: sunk so it never floats on a side slope
  let side = 0; if (!flat) for (const z of [-1, 1]) side = Math.max(side, hm - w.hU(m.clone().addScaledVector(F.z, z * Math.max(.1, c.t / 2) / R).normalize()));
  const basis = new THREE.Matrix4().makeBasis(F.x, F.y, F.z); g.quaternion.setFromRotationMatrix(basis);
  g.position.copy(m).multiplyScalar(R + hm - Math.min(.5, side) - (S.wall ? .04 : 0)); g.userData.mat = S.mat;
  return {g, m, F, len, geos, ea, eb}; }
function toughOf(w, S) { const Sc = w.cfg.scenery || {}, P = w.cfg.pillars || {}; return S.tough === 'fort' ? (P.hp || 120) * 2 : S.tough === 'stone' ? P.hp || 120 : Sc.hp || 40; }
function drop(w) { const L = w._fnItems || []; w._fnItems = [];
  for (const it of L) { if (it.fadeU) w.setFade(it, 1); if (w._dropStump) w._dropStump(it); if (it.mesh.parent) it.mesh.parent.remove(it.mesh); const i = w.items.indexOf(it); if (i >= 0) w.items.splice(i, 1);
    for (let j = w.solids.length - 1; j >= 0; j--) if (w.solids[j].item === it) w.solids.splice(j, 1);
    (it.fnGeos || []).forEach(g => { g.dispose(); const k = w.geos.indexOf(g); if (k >= 0) w.geos.splice(k, 1); }); it.dead = true; } }
/* (re)build every painted fence of world w from dab list L (worldpaint.js build(): clear = things the generator put on the
   line make way; the page while painting: only the fences are made again). Returns the number of pieces. */
function build(w, L, clear) { drop(w); w._fnRuns = []; if (!L || !L.length || !w.items) return 0; const R = w.R, st = strokes(L); let n = 0;
  for (const s of st) { const S = s.S;
    if (!kitOk(S)) { const K = EK(); if (K && (K.state(S.kit) == null || K.state(S.kit) === 0)) { w.kitWait = true; K.loadKits([S.kit]); } continue; }
    const {posts, closed} = layout(s, R), sz = pieceSize(S, s.s), q = WorldPaint.rng(s.z * 7 + 3); w._fnRuns.push({a: s.a, k: s.k, posts});
    if (clear) for (let i = 1; i < posts.length; i++) { const l = arc(posts[i - 1], posts[i], R), k = Math.max(1, Math.ceil(l)); for (let j = 0; j <= k; j++) WorldPaint.erase(w, lerpU(posts[i - 1], posts[i], j / k), sz.t / 2 + .45, true); }
    // the ground as it was when the run was painted: a cover / bridge painted later lies over it (worldpaint.js build())
    w._dkTo = s.last; const np = posts.length - 1, gone = [];
    for (let i = 1; i <= np; i++) gone[i] = arc(posts[i - 1], posts[i], R) < .05 || !!(w.wetU && w.wetU(lerpU(posts[i - 1], posts[i], .5)));
    const off = i => closed ? gone[(i - 1 + np) % np + 1] : i < 1 || i > np || gone[i];   // no piece there (a run's end, water)
    for (let i = 1; i <= np; i++) { const a = posts[i - 1], b = posts[i]; if (gone[i]) { q(); continue; }
      const c = {s: s.s, q, t: sz.t, first: off(i - 1), last: off(i + 1), ca: off(i - 1) ? 0 : turnAt(posts, i - 1, closed), cb: off(i + 1) ? 0 : turnAt(posts, i, closed)};
      const mid = lerpU(a, b, .5);
      let P; try { P = piece(w, S, a, b, c); } catch (e) { console.warn('PB3 fence piece', S.k, e); P = null; } if (!P) continue;
      P.geos.forEach(g => w.geos.push(g));
      const cols = [], nc = Math.max(1, Math.round((P.len + P.ea + P.eb) / .7)); for (let j = 0; j < nc; j++) { const x = -P.len / 2 - P.ea + (j + .5) * (P.len + P.ea + P.eb) / nc;
        cols.push({u: mid.clone().addScaledVector(P.F.x, x / R).normalize(), r: Math.max(.2, sz.t / 2 + .05), h: sz.h}); }
      // stone / metal / castle break like the rock pillars (their smash-through rules and Pillar HP), wood like scenery
      const hp = toughOf(w, S), it = w._addItem('prop', S.tough === 'wood' ? 'scenery' : 'pillars', mid, P.g, cols, {hp, maxHp: hp, solid: true, color: S.col || 0x8a8070, height: sz.h, fence: S.k});
      if (!it) { P.geos.forEach(g => g.dispose()); continue; } it.painted = true; it.di = s.last; it.fnGeos = P.geos; w._fnItems.push(it); n++;
      if (w.dkN) { const h = w.hU(mid); w._dkTo = null; if (w.hU(mid) > h + .3) { it.under = true; it.cols.forEach(q2 => { q2.un = true; }); } w._dkTo = s.last; } }
    w._dkTo = null; }
  w.fenceStats = {pieces: n, runs: w._fnRuns.length}; return n; }

/* ---------------------------------------------------------------- joining (the page) */
// the nearest post (or point on a piece) of the fences now standing, within rad (m) of u: {u, post} or null
function snap(w, u, rad, skipK) { const R = w.R; let best = null, bd = rad;
  for (const r of w._fnRuns || []) { if (skipK != null && r.k === skipK) continue; const P = r.posts; for (let i = 0; i < P.length; i++) { const d = arc(P[i], u, R); if (d < bd) { bd = d; best = {u: P[i].clone(), post: true}; } } }
  if (best) return best; bd = rad;
  for (const r of w._fnRuns || []) { if (skipK != null && r.k === skipK) continue; const P = r.posts; for (let i = 1; i < P.length; i++) { const ab = V3().subVectors(P[i], P[i - 1]), l = ab.lengthSq(); if (l < 1e-14) continue;
      const t = Math.max(0, Math.min(1, V3().subVectors(u, P[i - 1]).dot(ab) / l)), p = P[i - 1].clone().addScaledVector(ab, t).normalize(), d = arc(p, u, R); if (d < bd) { bd = d; best = {u: p, post: false}; } } }
  return best; }

/* ---------------------------------------------------------------- the painter's picture (js/asseticons.js) */
// a short run with a corner on flat ground: {g, h, r, free()} or null (its art is not in yet)
function mesh(w, id) { const D = WP() && WP().def(id), S = D && styleOf(id); if (!S || !kitOk(S)) return null;
  const Lp = pieceLen(S, 1), sz = pieceSize(S, 1), R = 1e5, k = Lp / R, at = (x, z) => new THREE.Vector3(x * k, 1, z * k).normalize(), q = WorldPaint.rng(7);
  if (EK()) EK().inkFor(w);
  const pts = S.kit && Lp > 3 ? [at(-.5, 0), at(.5, 0), at(.5, .8)] : [at(-1.4, 0), at(-.4, 0), at(.6, 0), at(.6, 1)], fw = Object.assign(Object.create(w), {R, hU: () => 0});
  const g = new THREE.Group(), geos = []; let box = new THREE.Box3();
  for (let i = 1; i < pts.length; i++) { const c = {s: 1, q, t: sz.t, first: i === 1, last: i === pts.length - 1, ca: i === 1 ? 0 : turnAt(pts, i - 1), cb: turnAt(pts, i)};
    const P = piece(fw, S, pts[i - 1], pts[i], c, true); if (!P) continue; geos.push(...P.geos);
    // planet frame round +Y -> the picture's own frame (x, up, z)
    P.g.position.set(P.m.x * R, P.g.position.length() - R, P.m.z * R); g.add(P.g); }
  if (!g.children.length) return null; g.updateMatrixWorld(true); box.setFromObject(g); const cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2; g.children.forEach(o => { o.position.x -= cx; o.position.z -= cz; });
  return {g, h: box.max.y, r: Math.max(box.max.x - box.min.x, box.max.z - box.min.z) / 2, free: () => geos.forEach(x => x.dispose())}; }

return {STYLES, ASSETS, GAP, build, snap, mesh, styleOf, strokes, layout};
})();
if (typeof window !== 'undefined') window.Fence3D = Fence3D;

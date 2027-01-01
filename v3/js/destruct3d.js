'use strict';
/* Destruct 3D (Daniel 2026-12-25): every structure on the planet breaks, and caves cave in.
   Loaded right after js/world3d.js (game, World Studio 3D, Interaction Studio 3D). It adds two settings sections
   (Structures: destruction, Cave collapse) and patches World3D.World so that items of the group 'buildings' (houses, city
   blocks, rooms, pads, barns, silos, grand trees, rock faces, and every new asset) are STRUCTURES:

   - Cells. A structure is split, lazily on its first hit, into a grid of cells in its own frame (cell_m wide, one row
     per ~3 m floor, at most 8 x 10 x 8). Each cell has HP from the structure's material class (wood, brick, stone,
     concrete, metal, glass, plant) x strength_pct. A hit damages the cells round its hit point (the given point, else the
     side of the structure facing the hit's direction at body height); a cell at 0 HP breaks.
   - Pieces. A module small enough to sit in one cell (village wall modules, posts, roof tiles, props) belongs to the cell
     its centre is in: when the cell breaks the REAL piece flies off as debris (no copy, no new geometry). Big single
     meshes (a whole city block, a barn, a silo) and merged structures (EnvKits.mergeStructure: attribute pbMod + group
     userData.pbModules) are cut in the fragment shader instead (the technique of Frostbite 2's destruction masks):
     a tiny alive table texture per structure, the cell (or module) of each fragment looked up in it, a jittered blocky
     edge, a dark cel band along the break and dark backfaces, so a hole never reads as a hollow shell. Materials are
     cloned only for the meshes of a structure that has been hit, with the original shader hooks (wind, ink push)
     chained, and setFade (camera see-through) keeps the cut.
   - Support. After every break the cells still standing are flood-filled from the ground row: up from a supported cell,
     sideways only into a cell with two supported neighbours on its floor (a span) - so a lost corner drops the floor
     over it and a cut ground floor brings down that side. Unsupported cells fall (their pieces drop, rubble lands as a
     hazard under them).
   - Collapse. Below collapse_pct % of the cells standing, or ground_pct % of the ground row, the structure comes down in
     stages: a shake with dust out of the cracks, a lean toward the weak (lost) side, a sink that speeds up under gravity
     behind a rising dust skirt, a settle; then it is gone and a low rubble pile (rubble_pct % of its height) is left,
     which blocks like a low wall, can be jumped onto, and can itself be blasted away.
   - Colliders. Every collider column shrinks to the top of the highest cell left standing over it, or goes (c.off);
     World.solidsDirty tells planet.js to rebuild its per-tick solids.
   - Falling rock. Falling floors, collapses and cave-ins raise hazards (World.onHazard, planet.js planetHazard):
     setting rock_hits = push (default: hurt + pushed clear), hurt, trap (hurt + pinned trap_ms) or off.
   - Debris. One shared chunk geometry and one shared puff geometry per world, toon materials from the world's cache,
     the live count capped at debris_max (puffs at 48).

   Caves (Regions, js/regions.js buildCave): groundHit(u, dmg, radius) is called for blasts, landed hits, shots into the
   ground, FX impacts and low beams. A single hit of at least mouth_damage within mouth_m of a cave mouth, or the wear of
   hits over its tunnel / cavern (roof_hp in all; weaker entrance hits count half), brings it down: warn_s of rumble,
   dust and small stones from the roof, then the cave-in: the cave's carve strips are switched off, the ground mesh is
   re-baked round it (so drawn ground, heights, collisions and the camera agree: the mountain is solid again), the roof
   lid goes, everything inside is crushed, fighters inside are hurt and pushed out of the mouth (or pinned on top with
   trap), boulders seal the mouth, a sinkhole crater opens over the cavern on a roof cave-in. */
const Destruct3D = (function () {
const V = () => new THREE.Vector3();
const MATS = {
  wood:     {hp: 45,  col: 0x8a6a45, dust: 0xa89478, n: 5, sz: .9},
  brick:    {hp: 70,  col: 0x9a5a44, dust: 0xb39a86, n: 6, sz: 1},
  stone:    {hp: 85,  col: 0x8d8a84, dust: 0xb2ada4, n: 6, sz: 1.1},
  concrete: {hp: 100, col: 0x9a9da2, dust: 0xbfc0c2, n: 6, sz: 1.1},
  metal:    {hp: 130, col: 0x6f7780, dust: 0x9aa0a8, n: 4, sz: .8},
  glass:    {hp: 12,  col: 0xbfe6f2, dust: 0xdff4fa, n: 7, sz: .5},
  plant:    {hp: 40,  col: 0x5b4430, dust: 0x8f7a5a, n: 5, sz: .9}};
const MAT_IDS = Object.keys(MATS);
const SECTIONS = [
  {id: 'structures', title: 'Structures: destruction', help: 'Daniel 2026-12-25: every structure breaks. A hit knocks out the cells of the structure round it (real wall pieces fly off, big meshes get jagged holes); floors with nothing under them fall; past a point the whole thing leans, sinks behind a dust skirt and leaves a rubble pile. Mountains and the ground itself are landscape (craters and trenches only), except caves, which cave in (Cave collapse).', fields: [
    ['enabled', 'Structures break', 'bool', true, 0, 0, 0, 'Off = buildings and set pieces only block, as before.'],
    ['placeholders', 'Placeholder buildings (drafting only)', 'bool', false, 0, 0, 0, 'Buildings that are one solid block (not built from modules): the town / metro blocks used when the city kit is missing, solid imported parts. Daniel 2026-12-25: left out of generated worlds, kept only for drafting. Tick to bring them back (they break like everything else). Modular kit builds and natural pieces are always in.'],
    ['cell_m', 'Cell size (m)', 'num', 2.2, 1, 6, 0.1, 'Each structure is split into cells this wide (one row per floor, about 3 m). A hit breaks the cells round it: smaller = finer holes.'],
    ['strength_pct', 'Strength (%)', 'num', 100, 10, 1000, 5, 'Multiplies every material\'s HP per cell: wood 45, brick 70, stone 85, concrete 100, metal 130, glass 12, plant 40.'],
    ['hit_reach_m', 'Hit reach (m)', 'num', 1.4, 0.3, 6, 0.1, 'How far round its hit point a hit damages cells (it grows with the damage).'],
    ['break_speed', 'Thrown fighter smashes through at (px/s)', 'num', 1500, 200, 6000, 50, 'A thrown fighter at least this fast breaks the wall it meets and keeps flying (70 % speed); slower = a WALL SPLAT.'],
    ['splat', 'Wall splat', 'bool', true, 0, 0, 0, 'A hard throw into a wall that holds = WALL SPLAT.'],
    ['collapse_pct', 'Collapses below (% of cells standing)', 'num', 50, 5, 95, 1, ''],
    ['ground_pct', 'Or ground floor below (%)', 'num', 45, 5, 95, 1, 'Knock out enough of the ground floor and the rest comes down with it.'],
    ['collapse_s', 'Collapse time (s)', 'num', 2.2, 0.8, 6, 0.1, 'Shake with dust from the cracks, lean toward the weak side, sink under gravity behind a dust skirt, settle.'],
    ['lean_deg', 'Lean (deg)', 'num', 12, 0, 40, 1, 'How far it tips toward the side that lost its support as it goes down.'],
    ['rubble_pct', 'Rubble pile (% of its height)', 'num', 16, 0, 50, 1, '0 = no pile. The pile blocks like a low wall (cover, can be jumped onto) and can be blasted away.'],
    ['debris_max', 'Most debris pieces at once', 'num', 160, 20, 600, 10, 'Chunks and flying wall pieces on the whole planet; past this no new chunks are thrown (dust still is).'],
    ['rock_hits', 'Falling rubble on fighters', 'pick', 'push', [['push', 'Hurts and pushes clear'], ['hurt', 'Hurts only'], ['trap', 'Hurts and pins (trapped)'], ['off', 'Harmless']], 0, 0, 'Falling floors, collapses and cave-ins.'],
    ['rock_damage', 'Falling rubble damage', 'num', 18, 0, 200, 1, 'A collapse or cave-in deals this; a falling piece of floor half.'],
    ['push_px_s', 'Pushed clear at (px/s)', 'num', 900, 0, 4000, 25, ''],
    ['trap_ms', 'Pinned for (ms)', 'num', 1400, 100, 6000, 50, 'Only with "Hurts and pins".']]},
  {id: 'cavecollapse', title: 'Cave collapse', help: 'Caves (Regions) cave in when their mountain is hit hard at the entrance, or worn down by hits over the tunnel and cavern. The mountain is solid again afterwards; fighters inside are hurt and pushed out of the mouth (Structures: Falling rubble).', fields: [
    ['enabled', 'Caves can collapse', 'bool', true, 0, 0, 0, ''],
    ['mouth_m', 'Entrance zone (m)', 'num', 8, 2, 25, 0.5, 'Hits this close to a cave mouth are hits on its entrance.'],
    ['mouth_damage', 'Entrance: one hit of at least', 'num', 60, 1, 500, 1, 'A single hit, blast, shot or FX this strong at the entrance brings the cave down.'],
    ['roof_hp', 'Roof strength (total damage)', 'num', 450, 20, 5000, 10, 'Hits on the mountain over the tunnel and cavern (and weaker entrance hits, at half) wear it down; at 0 the roof caves in.'],
    ['roof_min', 'Roof: hits under this are ignored', 'num', 20, 0, 300, 1, ''],
    ['warn_s', 'Warning before it falls (s)', 'num', 0.8, 0, 3, 0.05, 'Rumble, dust and small stones from the roof first.'],
    ['sinkhole', 'Sinkhole on top (roof cave-in)', 'bool', true, 0, 0, 0, 'A crater opens on the mountain over the cavern.'],
    ['seal', 'Boulders seal the entrance', 'bool', true, 0, 0, 0, 'Breakable boulders pile up at the mouth.']]}];
if (typeof World3D !== 'undefined' && !World3D.SECTIONS.some(s => s.id === 'structures')) World3D.SECTIONS.push(...SECTIONS);

// the builds that were in the world before 2026-12-25 and can't stay (Daniel): placeholders unless the item says otherwise
const KEEP = /^(grand_tree|rock_face|part:.*Grand.*)$/;
function isPlaceholder(o) { if (o.placeholder != null) return !!o.placeholder; return !(o.bkind && KEEP.test(o.bkind)); }
function guessMat(it) { if (it.mat && MATS[it.mat]) return it.mat; const k = it.bkind || '';
  if (/grand|tree/i.test(k)) return 'plant'; if (/rock/i.test(k)) return 'stone'; if (/^(room|pad)$/.test(k)) return 'metal';
  if (/^house|tower_house/.test(k)) return 'brick'; if (/Building_|part:|city/.test(k)) return 'concrete'; return 'stone'; }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const S0 = W => W.cfg.structures || {};

const P = World3D.World.prototype;

/* ---------------------------------------------------------------- registration */
const _add = P._addItem;
P._addItem = function (kind, group, u, mesh, cols, o) {
  if (group === 'buildings') { const S = S0(this); o = Object.assign({}, o || {});
    o.placeholder = isPlaceholder(o); if (o.placeholder && !S.placeholders) return null;   // left out of the world
    o.breakable = S.enabled !== false; }
  return _add.call(this, kind, group, u, mesh, cols, o); };
// _buildKitBuilds asks before it builds (no work for a piece that is left out)
P.placeholderSkip = function (kind, ph) { return !S0(this).placeholders && (ph != null ? !!ph : isPlaceholder({bkind: kind})); };

/* ---------------------------------------------------------------- shared pools */
P._dPool = function () { if (this._dp) return this._dp;
  const cg = new THREE.DodecahedronGeometry(1, 0), pg = new THREE.IcosahedronGeometry(1, 0); this.geos.push(cg, pg);
  this._dp = {cg, pg, n: 0, puffs: 0, mats: [], list: []}; this.hazards = this.hazards || []; return this._dp; };
P._dCount = function () { let n = 0, p = 0; for (const d of this.debris) { if (d.puff) p++; else n++; } return [n, p]; };
// a chunk at planet-root point p, velocity v, size sz, colour col
P._dChunk = function (p, v, sz, col, life) { const D = this._dPool(); const m = new THREE.Mesh(D.cg, this.toon(col)); const ink = new THREE.Mesh(D.cg, this.inkMat); ink.scale.setScalar(1.14); m.add(ink);
  m.scale.set(sz * (.7 + Math.random() * .6), sz * (.5 + Math.random() * .5), sz * (.7 + Math.random() * .6)); m.position.copy(p); m.rotation.set(Math.random() * 6, Math.random() * 6, 0); this.root.add(m);
  this.debris.push({m, v, life: life || (1.3 + Math.random()), t: 0, spin: new THREE.Vector3((Math.random() - .5) * 14, (Math.random() - .5) * 14, (Math.random() - .5) * 14), sz}); };
P._dPuff = function (p, size, col, v, life) { const D = this._dPool(); if (D.puffs >= 32) return;
  const b = this.basic(col, {transparent: true, opacity: .5, depthWrite: false}), pm = b.clone(); pm.defines = Object.assign({}, b.defines || {});
  const m = new THREE.Mesh(D.pg, pm);
  m.scale.setScalar(size); m.position.copy(p); this.root.add(m); D.puffs++;
  this.debris.push({m, v: v || V(), life: Math.min(1.4, life || (.8 + Math.random() * .5)), t: 0, puff: true, dpuff: true, s0: size}); };
P._dRoom = function () { const [n] = this._dCount(); return Math.max(0, (S0(this).debris_max || 160) - n); };
P._hazard = function (h) { this._dPool(); h.at = this.time + (h.delay || 0); this.hazards.push(h); };

/* ---------------------------------------------------------------- the structure (lazy, first hit) */
P._structInit = function (it) {
  const m = it.mesh, S = S0(this), p0 = m.position.clone(), q0 = m.quaternion.clone(), s0 = m.scale.clone(), par = m.parent;
  if (par) par.remove(m);   // measured in its own frame: away from the (rolling) planet group for a moment
  m.position.set(0, 0, 0); m.quaternion.identity(); m.scale.set(1, 1, 1); m.updateMatrixWorld(true);
  let node = m; while (!node.isMesh && node.children.length === 1) node = node.children[0];
  const merged = m.userData.pbModules || (node.userData && node.userData.pbModules);
  let units = node.isMesh ? [node] : node.children.filter(c => c.visible !== false);
  const B = new THREE.Box3(), ub = units.map(u => { const b = new THREE.Box3().setFromObject(u); if (!b.isEmpty()) B.union(b); return b; });
  if (B.isEmpty()) { m.position.copy(p0); m.quaternion.copy(q0); m.scale.copy(s0); if (par) par.add(m); m.updateMatrixWorld(true); return (it.st = null); }
  const sz = B.getSize(V()), cm = clamp(S.cell_m || 2.2, .5, 20);
  const nx = clamp(Math.round(sz.x / cm), 1, 8), nz = clamp(Math.round(sz.z / cm), 1, 8), ny = clamp(Math.round(sz.y / 3.1), 1, 10);
  const cs = new THREE.Vector3(sz.x / nx, sz.y / ny, sz.z / nz), mat = guessMat(it), M = MATS[mat];
  const hp = M.hp * (S.strength_pct || 100) / 100, cells = [];
  for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++)
    cells.push({i: cells.length, x, y, z, c: new THREE.Vector3(B.min.x + (x + .5) * cs.x, B.min.y + (y + .5) * cs.y, B.min.z + (z + .5) * cs.z), hp, alive: true, units: [], r: true});
  const cellAt = p => cells[clamp(Math.floor((p.x - B.min.x) / cs.x), 0, nx - 1) + nx * (clamp(Math.floor((p.z - B.min.z) / cs.z), 0, nz - 1) + nz * clamp(Math.floor((p.y - B.min.y) / cs.y), 0, ny - 1))];
  const st = {B, sz, n: [nx, ny, nz], cs, cells, cellAt, mat, hp, total: cells.length, alive: cells.length, cut: [], cutOn: false, tex: null, mod: null, cols: [], cols0: [], colours: []};
  // pieces: small ones belong to a cell (hidden / thrown when it goes); big ones are cut in the shader
  // cells no piece reaches (roof voids, open interiors of modular builds) are empty: they neither take hits nor count
  const cb = new THREE.Box3(), hs = cs.clone().multiplyScalar(.42);
  cells.forEach(c => { cb.min.copy(c.c).sub(hs); cb.max.copy(c.c).add(hs); if (!ub.some(b => !b.isEmpty() && b.intersectsBox(cb))) { c.alive = false; c.empty = true; st.total--; st.alive--; } });
  const big = [];
  units.forEach((u, k) => { const b = ub[k]; if (b.isEmpty()) return; const s = b.getSize(V());
    if (!merged && units.length > 1 && s.x <= cs.x * 1.6 && s.y <= cs.y * 1.6 && s.z <= cs.z * 1.6) cellAt(b.getCenter(V())).units.push(u); else big.push(u); });
  // merged (EnvKits.mergeStructure): modules -> cells, the shader looks each fragment's module up
  if (merged) st.mod = merged.map(md => { const b = md.box || [0, 0, 0, 0, 0, 0]; return cellAt(new THREE.Vector3((b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2)).i; });
  const inv = new THREE.Matrix4();
  big.forEach(u => u.traverse(o => { if (!o.isMesh || !o.material || Array.isArray(o.material)) return; o.updateMatrixWorld(true); st.cut.push({o, rel: o.matrixWorld.clone()}); }));
  // colours for the debris (the asset's own materials, else the material class)
  m.traverse(o => { if (!o.isMesh || !o.material || o.material === this.inkMat || o.material === this._kitInk) return; let cs = o.material.color ? [o.material.color] : [];
    const va = o.material.userData.pbKeepColors && o.geometry.attributes.color;   // a one-mesh fence section: its colours are in the vertices
    if (va) { cs = []; for (let i = 0; i < va.count; i += 24) cs.push(new THREE.Color(va.getX(i), va.getY(i), va.getZ(i))); }
    for (let c of cs) { const hsl = {}; c.getHSL(hsl); if (hsl.l > .93 || hsl.l < .05) continue; if (hsl.l > .7 || hsl.s < .08) c = c.clone().lerp(new THREE.Color(M.col), .65); const hx = c.getHex(); if (!st.colours.includes(hx) && st.colours.length < 4) st.colours.push(hx); } });
  if (!st.colours.length) st.colours.push(M.col, it.color || M.col);
  m.position.copy(p0); m.quaternion.copy(q0); m.scale.copy(s0); if (par) par.add(m); m.updateMatrixWorld(true);
  // collider columns -> the cell column over them
  const qi = q0.clone().invert(), L = p0.length();
  it.cols.forEach(c => { const lp = c.u.clone().multiplyScalar(L).sub(p0).applyQuaternion(qi); st.cols.push({c, x: clamp(Math.floor((lp.x - B.min.x) / cs.x), 0, nx - 1), z: clamp(Math.floor((lp.z - B.min.z) / cs.z), 0, nz - 1), h0: c.h}); });
  it.st = st; return st; };

// shader cut for the big / merged meshes (on the first break only)
const CUT_KEY = 'pbCells';
P._structCut = function (it, st) { if (st.cutOn || !st.cut.length) return; st.cutOn = true;
  const nTab = st.mod ? st.mod.length : st.total, data = new Uint8Array(Math.max(1, nTab) * 4).fill(255);
  const tex = new THREE.DataTexture(data, Math.max(1, nTab), 1, THREE.RGBAFormat); tex.needsUpdate = true; st.tex = tex;
  const Un = {pbTex: {value: tex}, pbMin: {value: st.B.min.clone()}, pbSz: {value: st.cs.clone()}, pbN: {value: new THREE.Vector3(st.n[0], st.n[1], st.n[2])}, pbNT: {value: nTab}};
  const mats = this._dMats || (this._dMats = []);
  st.cut.forEach(e => { const o = e.o, m0 = o.material, useMod = !!(st.mod && o.geometry && o.geometry.attributes.pbMod), prev = m0.onBeforeCompile, key0 = m0.customProgramCacheKey ? m0.customProgramCacheKey() : '';
    const m = m0.clone(); m.defines = Object.assign({}, m0.defines || {}); if (useMod) m.defines.PB_MOD = ''; if (m.side === THREE.FrontSide && m0 !== this.inkMat && m0 !== this._kitInk) m.side = THREE.DoubleSide;
    const rel = {value: e.rel};
    const hook = function (sh, r) { if (prev) prev.call(this, sh, r); Object.assign(sh.uniforms, Un); sh.uniforms.pbRel = rel;
      sh.vertexShader = 'uniform mat4 pbRel;\nvarying vec3 vPbL;\n#ifdef PB_MOD\nattribute float pbMod;\nvarying float vPbM;\n#endif\n' + sh.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nvPbL = ( pbRel * vec4( transformed, 1.0 ) ).xyz;\n#ifdef PB_MOD\nvPbM = pbMod;\n#endif');
      sh.fragmentShader = 'uniform sampler2D pbTex;\nuniform vec3 pbMin, pbSz, pbN;\nuniform float pbNT;\nvarying vec3 vPbL;\n#ifdef PB_MOD\nvarying float vPbM;\n#endif\n' +
        'float pbH3( vec3 p ) { return fract( sin( dot( p, vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 ); }\n' +
        'float pbHash( vec3 p ) { vec3 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );\n' +
        '  return mix( mix( mix( pbH3( i ), pbH3( i + vec3( 1, 0, 0 ) ), f.x ), mix( pbH3( i + vec3( 0, 1, 0 ) ), pbH3( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),\n' +
        '              mix( mix( pbH3( i + vec3( 0, 0, 1 ) ), pbH3( i + vec3( 1, 0, 1 ) ), f.x ), mix( pbH3( i + vec3( 0, 1, 1 ) ), pbH3( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z ); }\n' +
        'float pbAt( vec3 p ) { vec3 c = clamp( floor( ( p - pbMin ) / pbSz ), vec3( 0.0 ), pbN - 1.0 ); float i = c.x + pbN.x * ( c.z + pbN.z * c.y ); return texture2D( pbTex, vec2( ( i + 0.5 ) / pbNT, 0.5 ) ).r; }\n' +
        sh.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nfloat pbE = 1.0;\n{\n#ifdef PB_MOD\n  if ( texture2D( pbTex, vec2( ( vPbM + 0.5 ) / pbNT, 0.5 ) ).r < 0.5 ) discard;\n#else\n' +
          '  vec3 q = vPbL * 1.6, j = vec3( pbHash( q ), pbHash( q + 7.1 ), pbHash( q + 3.7 ) ) - 0.5;\n  vec3 pj = vPbL + j * pbSz * 0.55;\n  if ( pbAt( pj ) < 0.5 ) discard;\n' +
          '  float pbR = 0.16;   // the broken edge: a dark band only where a hole is this close (in cells)\n' +
          '  if ( pbAt( pj + vec3( pbSz.x * pbR, 0, 0 ) ) < 0.5 || pbAt( pj - vec3( pbSz.x * pbR, 0, 0 ) ) < 0.5 || pbAt( pj + vec3( 0, pbSz.y * pbR, 0 ) ) < 0.5 ||\n' +
          '       pbAt( pj - vec3( 0, pbSz.y * pbR, 0 ) ) < 0.5 || pbAt( pj + vec3( 0, 0, pbSz.z * pbR ) ) < 0.5 || pbAt( pj - vec3( 0, 0, pbSz.z * pbR ) ) < 0.5 ) pbE = 0.3;\n#endif\n  if ( !gl_FrontFacing ) pbE *= 0.3;\n}')
          .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.rgb *= pbE;'); };
    m.onBeforeCompile = hook; m.pbHook = hook; m.customProgramCacheKey = () => key0 + CUT_KEY + (useMod ? 'M' : '');
    o.userData.pbCutFrom = m0; o.material = m; mats.push(m); });
  this.geos.push(tex); };
P._structTex = function (st) { if (!st.tex) return; const d = st.tex.image.data;
  if (st.mod) st.mod.forEach((ci, k) => { d[k * 4] = st.cells[ci].alive ? 255 : 0; }); else st.cells.forEach(c => { d[c.i * 4] = c.alive ? 255 : 0; });
  st.tex.needsUpdate = true; };

// structure frame <-> planet-root space
P._sToRoot = function (it, p) { return p.clone().multiply(it.mesh.scale).applyQuaternion(it.mesh.quaternion).add(it.mesh.position); };
P._sFromRoot = function (it, p) { return p.clone().sub(it.mesh.position).applyQuaternion(it.mesh.quaternion.clone().invert()).divide(it.mesh.scale); };
P._sDirL = function (it, dir) { if (!dir) return null; const d = dir.clone().applyQuaternion(it.mesh.quaternion.clone().invert()); d.y = 0; return d.lengthSq() > 1e-9 ? d.normalize() : null; };

/* ---------------------------------------------------------------- hits */
// dmg, speed (px/s of a thrown fighter), dir (planet tangent the hit travels along), at (planet-root point, optional)
P.structHit = function (it, dmg, speed, dir, at) {
  if (it.dead) return null; const S = S0(this); if (S.enabled === false || !it.breakable) return 'block';
  const st = it.st === undefined ? this._structInit(it) : it.st; if (!st) return 'block'; if (st.down) return 'break';
  const smash = speed && speed >= (S.break_speed || 1500); let D = Math.max(dmg || 0, speed ? speed / 25 : 0); if (smash) D = Math.max(D, st.hp * 2.2);
  if (!(D > 0)) return 'chip';
  const dl = this._sDirL(it, dir), B = st.B, c0 = B.getCenter(V());
  let p;
  if (at) p = this._sFromRoot(it, at);
  else { p = c0.clone(); p.y = Math.min(B.max.y - .2, B.min.y + 1.2);   // the side facing the hit, at body height
    if (dl) { const hx = st.sz.x / 2, hz = st.sz.z / 2, t = Math.min(hx / Math.max(1e-6, Math.abs(dl.x)), hz / Math.max(1e-6, Math.abs(dl.z))); p.x -= dl.x * t * .92; p.z -= dl.z * t * .92; } }
  const reach = (S.hit_reach_m || 1.4) * (1 + Math.min(2.5, D / 90)) * (smash ? 1.3 : 1), broke = [], half = Math.min(st.cs.x, st.cs.y, st.cs.z) * .5, w = V();
  // distance from the hit, depth (along the hit) counting double: a hit bites into the face it lands on, not through the building
  const dist = c => { w.subVectors(c.c, p); if (dl) { const a = w.x * dl.x + w.z * dl.z; if (a > 0) { w.x += dl.x * a; w.z += dl.z * a; } } return Math.max(0, w.length() - half); };
  // nothing standing round the spot (a hole is already there): the hit lands on the nearest face still standing
  let near = null, nd = Infinity; for (const c of st.cells) if (c.alive) { const d = c.c.distanceTo(p); if (d < nd) { nd = d; near = c; } }
  if (near && nd - half > reach * .5) p.copy(near.c).addScaledVector(w.subVectors(p, near.c).normalize(), half);
  for (const c of st.cells) { if (!c.alive) continue; const d = dist(c); if (d > reach) continue;
    c.hp -= D * (1 - .6 * d / reach); if (c.hp <= 0) broke.push(c); }
  if (!broke.length) { if (D >= 10 && Math.random() < .6) this._dPuff(this._sToRoot(it, p), .35 + Math.min(.5, D / 200), MATS[st.mat].dust, it.u.clone().multiplyScalar(.5)); return 'chip'; }
  const atR = this._sToRoot(it, p), kf = it.fadeU ? it.fadeU.value : null;
  if (kf != null) this.setFade(it, 1);   // see-through (camera): cut / throw the real materials, then fade again
  for (const c of broke) this._cellGo(it, st, c, false, dl, atR, D);
  this._structSettle(it, st, dl, p);
  if (kf != null && !st.down) this.setFade(it, kf);
  if (st.down) return 'break';
  return smash && broke.some(c => c.y === 0) ? 'break' : 'chip'; };

// a cell goes: its pieces fly (hit) or drop (fall), chunks + dust
P._cellGo = function (it, st, c, fall, dl, atR, power) {
  if (!c.alive) return; c.alive = false; st.alive--; this._structCut(it, st);
  // debris sprays back out of the face that was hit (toward the hitter), else out from the middle
  const M = MATS[st.mat], up = it.u, wc = this._sToRoot(it, c.c), out = dl ? dl.clone().negate().applyQuaternion(it.mesh.quaternion) : wc.clone().sub(this._sToRoot(it, st.B.getCenter(V())));
  out.addScaledVector(up, -out.dot(up)); if (out.lengthSq() > 1e-6) out.normalize();
  const k = Math.min(2, (power || 40) / 60), room = this._dRoom();
  let used = 0;
  for (const u of c.units) { if (!u.parent || !u.visible) continue;
    if (used < room) { it.mesh.updateMatrixWorld(true); this.root.attach(u); used++;
      const v = fall ? up.clone().multiplyScalar(-1) : out.clone().multiplyScalar(2 + Math.random() * 4 * k).addScaledVector(up, 1 + Math.random() * 3);
      this.debris.push({m: u, s0v: u.scale.clone(), v, life: 1.6 + Math.random() * .8, t: 0, spin: new THREE.Vector3((Math.random() - .5) * (fall ? 1.5 : 5), (Math.random() - .5) * 2, (Math.random() - .5) * (fall ? 1.5 : 5)), sz: .4, unit: true}); }
    else u.visible = false; }
  const n = Math.min(room - used, c.units.length ? Math.ceil(M.n / 2) : M.n);
  const face = Math.max(st.cs.x, st.cs.z) * .5;
  for (let i = 0; i < n; i++) { const p = wc.clone().addScaledVector(up, (Math.random() - .5) * st.cs.y * .6).addScaledVector(out, fall ? 0 : face * (.6 + Math.random() * .5));
    const v = fall ? up.clone().multiplyScalar(-Math.random() * 2) : out.clone().multiplyScalar(2 + Math.random() * 5 * k).addScaledVector(up, 1.5 + Math.random() * 3.5);
    v.x += (Math.random() - .5) * 2; v.z += (Math.random() - .5) * 2; this._dChunk(p, v, (.22 + Math.random() * .4) * M.sz, i % 3 === 2 ? M.col : st.colours[i % st.colours.length]); }
  this._dPuff(wc.clone().addScaledVector(out, fall ? 0 : face), .8 + Math.random() * .7, M.dust, up.clone().multiplyScalar(.6).addScaledVector(out, 1.2));
  };

// support, colliders, alive table, collapse
P._structSettle = function (it, st, dl, p) {
  const [nx, ny, nz] = st.n, C = st.cells, at = (x, y, z) => (x < 0 || z < 0 || y < 0 || x >= nx || z >= nz || y >= ny) ? null : C[x + nx * (z + nz * y)];
  C.forEach(c => { c.r = c.alive && c.y === 0; });   // (empty cells: never alive, never support)
  for (let pass = 0, ch = true; ch && pass < 24; pass++) { ch = false;
    for (const c of C) { if (!c.alive || c.r) continue; const b = at(c.x, c.y - 1, c.z);
      let ok = b && b.r; if (!ok) { let n = 0; for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const q = at(c.x + dx, c.y, c.z + dz); if (q && q.r) n++; } ok = n >= 2; }
      if (ok) { c.r = true; ch = true; } } }
  const S = S0(this);
  const fell = C.filter(c => c.alive && !c.r); for (const c of fell) this._cellGo(it, st, c, true, dl, null, 30);
  if (fell.length) { const m = V(); fell.forEach(c => m.add(c.c)); m.divideScalar(fell.length); let r = 0, lo = Infinity; fell.forEach(c => { r = Math.max(r, Math.hypot(c.c.x - m.x, c.c.z - m.z)); lo = Math.min(lo, c.c.y); });
    const g = this._sToRoot(it, new THREE.Vector3(m.x, st.B.min.y, m.z)).normalize();   // one landing for the whole floor that came down
    this._hazard({u: g, r: r + Math.max(st.cs.x, st.cs.z) * .7, k: .5, delay: Math.sqrt(2 * Math.max(.5, lo - st.B.min.y) / 30)}); }
  // colliders: up to the highest standing cell over them
  for (const e of st.cols) { let top = -1; for (let y = ny - 1; y >= 0; y--) { const c = at(e.x, y, e.z); if (c && c.alive) { top = y; break; } }
    const g0c = at(e.x, 0, e.z);   // its ground cell broken (and not an empty one): walk / fly through under whatever still spans over it
    if (top < 0 || (g0c && !g0c.alive && !g0c.empty)) e.c.off = true; else e.c.h = Math.min(e.h0, (st.B.min.y + (top + 1) * st.cs.y) * (it.mesh.scale.y || 1)); }
  this.solidsDirty = true; this._structTex(st);
  let g0 = 0, gN = 0; for (const c of C) if (c.y === 0 && !c.empty) { gN++; if (c.alive) g0++; }
  if (st.alive / st.total * 100 < (S.collapse_pct || 50) || (gN && g0 / gN * 100 < (S.ground_pct || 45))) this._structDown(it, st, dl); };

// the staged collapse
P._structDown = function (it, st, dl) { if (st.down) return; st.down = true; const S = S0(this), m = it.mesh, B = st.B, c0 = B.getCenter(V());
  // weak side = where the ground row was lost (else away from the hit)
  const w = V(); let n = 0; for (const c of st.cells) if (c.y === 0 && !c.alive && !c.empty) { w.add(c.c).sub(c0); n++; } w.y = 0;
  if (w.lengthSq() < 1e-4 && dl) w.copy(dl); if (w.lengthSq() < 1e-6) w.set(Math.random() - .5, 0, Math.random() - .5); w.normalize();
  const hx = st.sz.x / 2, hz = st.sz.z / 2, t = Math.min(hx / Math.max(1e-6, Math.abs(w.x)), hz / Math.max(1e-6, Math.abs(w.z)));
  const pivot = new THREE.Vector3(c0.x + w.x * t, B.min.y, c0.z + w.z * t), axis = new THREE.Vector3(w.z, 0, -w.x).normalize();
  st.col = {t: 0, dur: clamp(S.collapse_s || 2.2, .3, 10), p0: m.position.clone(), q0: m.quaternion.clone(), pivot, axis, lean: (S.lean_deg == null ? 12 : S.lean_deg) * Math.PI / 180 * (.75 + Math.random() * .5), H: st.sz.y, skirt: 0, chunk: 0};
  if (this.onBreak) { try { this.onBreak(it, w.clone().applyQuaternion(m.quaternion), 120); } catch (e) { console.error(e); } }
  this._hazard({u: it.u.clone(), r: Math.hypot(hx, hz) + 1.5, k: 1, delay: st.col.dur * .5});
  this._collapsing = this._collapsing || []; this._collapsing.push(it); };
P._structStep = function (dt) {
  const L = this._collapsing; if (!L || !L.length) return;
  for (let i = L.length - 1; i >= 0; i--) { const it = L[i], st = it.st, k = st.col, m = it.mesh, M = MATS[st.mat]; k.t += dt;
    const shakeT = Math.min(.35, k.dur * .16), up = it.u, B = st.B;
    if (k.t < shakeT) { const j = .06 * (1 - k.t / shakeT * .4); m.position.copy(k.p0).add(new THREE.Vector3((Math.random() - .5) * j, 0, (Math.random() - .5) * j).applyQuaternion(k.q0));
      if (Math.random() < dt * 14) this._dPuff(this._sToRoot(it, new THREE.Vector3(B.min.x + Math.random() * st.sz.x, B.min.y + st.sz.y * (.4 + Math.random() * .6), B.min.z + Math.random() * st.sz.z)), .4 + Math.random() * .3, M.dust, up.clone().multiplyScalar(-1.5)); }
    else { const u = Math.min(1, (k.t - shakeT) / (k.dur - shakeT)), e = u * u * (3 - 2 * u), ang = k.lean * e, sink = k.H * .98 * u * u;
      const rq = new THREE.Quaternion().setFromAxisAngle(k.axis, ang), off = k.pivot.clone().sub(k.pivot.clone().applyQuaternion(rq)).applyQuaternion(k.q0);
      m.quaternion.copy(k.q0).multiply(rq); m.position.copy(k.p0).add(off).addScaledVector(up, -sink);
      k.skirt -= dt; if (k.skirt <= 0) { k.skirt = .14;   // dust skirt rising round the base
        for (let q = 0; q < 2; q++) { const a = Math.random() * 6.28, r = Math.hypot(st.sz.x, st.sz.z) * .5 * (.8 + Math.random() * .4);
          const lp = new THREE.Vector3(B.getCenter(V()).x + Math.cos(a) * r, B.min.y + .3, B.getCenter(V()).z + Math.sin(a) * r), wp = lp.clone().applyQuaternion(k.q0).add(k.p0);
          const v = wp.clone().sub(k.p0); v.addScaledVector(up, -v.dot(up)); v.normalize().multiplyScalar(1.2 + Math.random() * 1.5).addScaledVector(up, .8 + Math.random() * 1.2);
          this._dPuff(wp, .6 + Math.random() * .8 * Math.min(1.6, k.H / 7), M.dust, v, .9 + Math.random() * .5); } }
      k.chunk -= dt; if (k.chunk <= 0 && u < .85) { k.chunk = .14; if (this._dRoom() > 0) { const a = Math.random() * 6.28, r = Math.hypot(st.sz.x, st.sz.z) * .45;
          const wp = new THREE.Vector3(B.getCenter(V()).x + Math.cos(a) * r, B.min.y + (k.H - sink) * Math.random(), B.getCenter(V()).z + Math.sin(a) * r).applyQuaternion(k.q0).add(k.p0);
          const v = wp.clone().sub(k.p0); v.addScaledVector(up, -v.dot(up)); v.normalize().multiplyScalar(2 + Math.random() * 3).addScaledVector(up, 1 + Math.random() * 2);
          this._dChunk(wp, v, (.25 + Math.random() * .35) * M.sz, st.colours[(Math.random() * st.colours.length) | 0]); } } }
    if (k.t >= k.dur) { L.splice(i, 1); m.visible = false; it.dead = true; it.regrowAt = 0; m.position.copy(k.p0); m.quaternion.copy(k.q0); this.solidsDirty = true; this._rubble(it, st); } } };

// the low rubble pile left behind (its own breakable item)
P._rubble = function (it, st) { const S = S0(this); if (!(S.rubble_pct > 0)) return;
  const D = this._dPool(), B = st.B, Hr = clamp(st.sz.y * S.rubble_pct / 100, .35, 3.2), rx = st.sz.x / 2, rz = st.sz.z / 2, g = new THREE.Group(), c0 = B.getCenter(V());
  const n = clamp(Math.round(st.sz.x * st.sz.z / 3), 8, 22);
  for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * .85, x = c0.x + Math.cos(a) * rx * r, z = c0.z + Math.sin(a) * rz * r, s = (1 - r * .6);
    const m = new THREE.Mesh(D.cg, this.toon(st.colours[i % st.colours.length])), ink = new THREE.Mesh(D.cg, this.inkMat); ink.scale.setScalar(1.06); m.add(ink);
    m.scale.set(Math.max(.4, rx * .3) * (.5 + Math.random() * .7), Hr * s * (.5 + Math.random() * .6), Math.max(.4, rz * .3) * (.5 + Math.random() * .7)); m.position.set(x, -Hr * .15, z); m.rotation.y = Math.random() * 6.28; g.add(m); }
  g.position.copy(it.mesh.position); g.quaternion.copy(it.mesh.quaternion);
  const cols = st.cols.length ? st.cols.map(e => ({u: e.c.u, r: e.c.r * 1.05, h: Hr})) : [{u: it.u, r: Math.max(rx, rz), h: Hr}];
  const Sc = this.cfg.scenery || {}, hp = (Sc.hp || 60) * 3, r = _add.call(this, 'rubble', 'scenery', it.u, g, cols, {hp, maxHp: hp, solid: true, color: st.colours[0], height: Hr, noRegrow: true});
  this.solidsDirty = true; };
const _brk = P.breakItem; P.breakItem = function (it, dir, power) { _brk.call(this, it, dir, power); if (it.noRegrow) it.regrowAt = 0; };

/* ---------------------------------------------------------------- caves */
const RG = () => (typeof Regions !== 'undefined' ? Regions : null);
// u stands in cave g: in its area AND on ground its carve lowered (the tunnel / cavern floor), not on the rock round it
P.inCave = function (g, u) { return !!(RG() && RG().inside(this, g, u, .5) && this.hU(u) < this.hNoCave(u) - 1); };
// a blast / hit / shot / FX at planet spot u (damage dmg, radius m): caves near it
P.groundHit = function (u, dmg, radius) { const C = this.cfg.cavecollapse; if (!C || !C.enabled || !this.regions || !RG() || !(dmg > 0)) return null;
  let res = null;
  for (const g of this.regions) { if (g.type !== 'cave' || g.down) continue;
    const dm = u.angleTo(g.mouth) * this.R - (radius || 0) * .5;
    if (dm < C.mouth_m) { if (dmg >= C.mouth_damage) { this._caveWarn(g, 'mouth'); res = 'collapse'; continue; } if (dmg >= C.roof_min) g.wear = (g.wear || 0) + dmg * .5; }
    else if (RG().inside(this, g, u, (radius || 0) * .5)) { if (dmg < C.roof_min) continue; g.wear = (g.wear || 0) + dmg; } else continue;
    if (g.wear >= C.roof_hp) { this._caveWarn(g, 'roof'); res = 'collapse'; }
    else { res = res || 'wear'; const p = u.clone().multiplyScalar(this.R + this.hU(u) + .4); this._dPuff(p, .6, this.pal.fog || 0xaaaaaa, u.clone().multiplyScalar(.6)); } }
  return res; };
P.caveState = function () { const C = this.cfg.cavecollapse || {}; return (this.regions || []).filter(g => g.type === 'cave').map(g => ({down: !!g.down, warn: !!g.warnT, wear: g.wear || 0, hp: C.roof_hp || 0})); };
P._caveWarn = function (g, why) { if (g.down || g.warnT != null) return; const C = this.cfg.cavecollapse; g.warnT = 0; g.why = why; g.warnS = Math.max(0, C.warn_s || 0);
  if (this.onCave) { try { this.onCave(g, 'warn'); } catch (e) { console.error(e); } }
  this._caves = this._caves || []; this._caves.push(g); };
P._caveStep = function (dt) { const L = this._caves; if (!L || !L.length) return; const rk = this.pal.rock[1], dust = this.pal.fog || 0xaaaaaa, R = this.R;
  for (let i = L.length - 1; i >= 0; i--) { const g = L[i]; g.warnT += dt;
    if (Math.random() < dt * 18) { const u = this._caveSpot(g), top = this.hNoCave(u), p = u.clone().multiplyScalar(R + top - .4);   // stones and dust from the roof
      if (this._dRoom() > 0) this._dChunk(p, u.clone().multiplyScalar(-1), .1 + Math.random() * .12, rk, .9); }
    if (Math.random() < dt * 6) this._dPuff(g.mouth.clone().multiplyScalar(R + this.hU(g.mouth) + 1.5 + Math.random() * 2), .7, dust, g.mouth.clone().multiplyScalar(-.3), 1.1);
    if (g.warnT >= g.warnS) { L.splice(i, 1); this._caveDown(g); } } };
P._caveSpot = function (g) { const R = this.R, F = RG().frameAt(g.c, 0);
  if (Math.random() < .5 && g.path && g.path.length > 1) { const t = Math.random(), N = g.path.length - 1, f = t * N, k = Math.min(N - 1, Math.floor(f)); return g.path[k].clone().lerp(g.path[k + 1], f - k).normalize(); }
  const a = Math.random() * 6.28, d = g.rad * Math.sqrt(Math.random()) * .9; return RG().loc(F, Math.cos(a) * d, Math.sin(a) * d, R); };
P._caveDown = function (g) { if (g.down) return; g.down = true; g.warnT = null; const R = this.R, C = this.cfg.cavecollapse, dust = this.pal.fog || 0xaaaaaa, rk = this.pal.rock;
  // fighters inside first (planet.js), while the tunnel still is one
  if (this.onHazard) { try { this.onHazard({cave: g, u: g.c.clone(), r: g.rad, k: 1}); } catch (e) { console.error(e); } }
  // everything inside is crushed (tested while the tunnel still is one, before the fill), the stalactites drop below
  for (const it of this.items) { if (it.dead || !this.inCave(g, it.u)) continue; it.dead = true; it.mesh.visible = false; it.regrowAt = 0; }
  this.solidsDirty = true;
  // fill it: its carve strips off, the ground re-baked round it
  const tag = (G, j) => { const mid = new THREE.Vector3(G[j] + G[j + 3], G[j + 1] + G[j + 4], G[j + 2] + G[j + 5]).normalize(); return RG().inside(this, g, mid, 3); };
  for (let j = 0, n = this.gn * 10; j < n; j += 10) if (this.gp[j + 9] === 3 && tag(this.gp, j)) { this.gp[j + 6] = 0; this.gs[j + 6] = 0; }
  this._caveRebake(g);
  if (g.lid) { g.lid.visible = false; g.lidU = null; }
  (g.hang || []).forEach(o => { o.visible = false; });
  // dust out of the mouth and over the roof, rocks down the slope
  const out = g.mouth.clone().sub(g.c); out.addScaledVector(g.mouth, -out.dot(g.mouth)); out.normalize();
  for (let q = 0; q < 14; q++) { const u = g.mouth.clone().addScaledVector(out, (Math.random() * 4) / R).normalize(); this._dPuff(u.clone().multiplyScalar(R + this.hU(u) + .5 + Math.random() * 2.5), 1.4 + Math.random() * 1.6, dust, out.clone().multiplyScalar(2 + Math.random() * 4).addScaledVector(u, .6), 1.6 + Math.random()); }
  for (let q = 0; q < 10; q++) { const u = this._caveSpot(g); this._dPuff(u.clone().multiplyScalar(R + this.hU(u) + .3), 1.2 + Math.random() * 1.2, dust, u.clone().multiplyScalar(1 + Math.random()), 1.5); }
  for (let q = 0; q < 16 && this._dRoom() > 0; q++) { const u = g.mouth.clone().addScaledVector(out, -Math.random() * 3 / R).normalize(), p = u.clone().multiplyScalar(R + this.hU(u) + 3 + Math.random() * 4);
    this._dChunk(p, out.clone().multiplyScalar(1 + Math.random() * 3).addScaledVector(u, -2), .25 + Math.random() * .4, rk[q % 2], 2 + Math.random()); }
  if (g.why === 'roof' && C.sinkhole) { try { this.crater(g.c, Math.max(2, Math.min(5, g.rad * .4))); } catch (e) { console.error(e); } }
  // boulders sealing the mouth (breakable)
  if (C.seal) { const side = new THREE.Vector3().crossVectors(g.mouth, out).normalize(), D = this._dPool();
    for (let q = 0; q < 4; q++) { const s = (q - 1.5) * 1.6 + (Math.random() - .5), u = g.mouth.clone().addScaledVector(side, s / R).addScaledVector(out, (Math.random() * 1.5) / R).normalize(), h = 1.3 + Math.random() * 1.2;
      const o = new THREE.Group(), m = new THREE.Mesh(D.cg, this.toon(rk[q % 2])), ink = new THREE.Mesh(D.cg, this.inkMat); ink.scale.setScalar(1.06); m.add(ink); m.scale.set(h * .8, h * .55, h * .75); m.position.y = h * .35; o.add(m);
      this.orient(o, u, -.2, Math.random() * 6.28); const Sc = this.cfg.scenery || {}, hp = (Sc.hp || 60) * 2;
      _add.call(this, 'rubble', 'scenery', u, o, [{r: h * .7, h: h * .9}], {hp, maxHp: hp, solid: true, color: rk[q % 2], height: h, noRegrow: true}); } }
  this.solidsDirty = true;
  if (this.onCave) { try { this.onCave(g, 'down'); } catch (e) { console.error(e); } } };
// re-bake the ground vertices round a cave (heights, normals, rock colours on the faces that moved)
P._caveRebake = function (g) { const geo = this.ground && this.ground.geometry; if (!geo) return; const R = this.R, pos = geo.attributes.position, col = geo.attributes.color;
  const cosR = Math.cos(Math.min(Math.PI, (g.reach + 10) / R)), v = V(), cache = new Map(), moved = new Uint8Array(Math.ceil(pos.count / 3));
  for (let i = 0; i < pos.count; i++) { v.set(pos.getX(i), pos.getY(i), pos.getZ(i)); const L = v.length(); v.divideScalar(L); if (v.dot(g.c) < cosR && v.dot(g.mouth) < cosR) continue;
    const key = Math.round(v.x * 4e4) + ',' + Math.round(v.y * 4e4) + ',' + Math.round(v.z * 4e4); let h = cache.get(key); if (h === undefined) { h = this.hU(v); cache.set(key, h); }
    if (Math.abs(R + h - L) < .01) continue; pos.setXYZ(i, v.x * (R + h), v.y * (R + h), v.z * (R + h)); moved[(i / 3) | 0] = 1; }
  if (col) { const rk0 = new THREE.Color(this.pal.rock[0]), rk1 = new THREE.Color(this.pal.rock[1]), tc = new THREE.Color();
    for (let f = 0; f < moved.length; f++) { if (!moved[f]) continue; const j = (Math.sin(f * 3 * 12.9898) * 43758.5453) % 1; tc.copy(j > 0 ? rk0 : rk1).multiplyScalar(.85 + Math.abs(j) * .15);
      for (let q = 0; q < 3; q++) col.setXYZ(f * 3 + q, tc.r, tc.g, tc.b); }
    col.needsUpdate = true; }
  // flat normals of the faces that moved only (the ground is non-indexed: one normal per face), not the whole planet
  const nr = geo.attributes.normal, a = V(), b = V(), c = V();
  if (nr) { for (let f = 0; f < moved.length; f++) { if (!moved[f]) continue; const i = f * 3; a.fromBufferAttribute(pos, i); b.fromBufferAttribute(pos, i + 1); c.fromBufferAttribute(pos, i + 2);
      c.sub(b); a.sub(b); c.cross(a).normalize(); for (let q = 0; q < 3; q++) nr.setXYZ(i + q, c.x, c.y, c.z); }
    nr.needsUpdate = true; } else geo.computeVertexNormals();
  pos.needsUpdate = true; geo.computeBoundingSphere(); };

/* ---------------------------------------------------------------- hooks into World */
const _hit = P.hitItem;
P.hitItem = function (it, dmg, speed, dir, at) { if (it && it.group === 'buildings') return this.structHit(it, dmg, speed, dir, at); return _hit.call(this, it, dmg, speed, dir); };
const _cleave = P.cleaveHitItem;
if (_cleave) P.cleaveHitItem = function (it, dmg, dir, slice, col) { if (it && it.group === 'buildings') { const r = this.structHit(it, dmg, 0, dir); return r === 'chip' ? 'chip' : r; } return _cleave.call(this, it, dmg, dir, slice, col); };
const _blast = P.blastU;
P.blastU = function (u, radius, dmg) { const n = _blast.call(this, u, radius, dmg); this.groundHit(u, dmg, radius); return n; };
const _upd = P.update;
P.update = function (dt, camPos, canRegrow) { _upd.call(this, dt, camPos, canRegrow); this._structStep(dt); this._caveStep(dt);
  if (this._dp) { this._dp.puffs = 0; for (const d of this.debris) { if (d.dpuff) { this._dp.puffs++; d.m.scale.setScalar(d.s0 * (1 + d.t * .6)); }
      else if (d.s0v) d.m.scale.copy(d.s0v).multiplyScalar(d.t > d.life - .4 ? Math.max(.01, (d.life - d.t) / .4) : 1); } }
  const H = this.hazards; if (H && H.length) for (let i = H.length - 1; i >= 0; i--) if (this.time >= H[i].at) { const h = H.splice(i, 1)[0]; if (this.onHazard) { try { this.onHazard(h); } catch (e) { console.error(e); } } } };
const _disp = P.dispose;
P.dispose = function () { (this._dMats || []).forEach(m => m.dispose()); this._dMats = []; this._collapsing = []; this._caves = []; this.hazards = []; _disp.call(this); };

return {SECTIONS, MATS, MAT_IDS, isPlaceholder, guessMat};
})();
if (typeof window !== 'undefined') window.Destruct3D = Destruct3D;

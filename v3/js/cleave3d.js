'use strict';
/* Ground cleaves in 3D (Daniel 2026-12-06: "5 unique slashing cleaves, ground and environment FX"). Shared by the V3 game
   and FX Studio 3D through fx3d.js (like eblade3d.js's swarms), and by World Studio 3D's test click.
   Any FX Studio effect with fx3d.cv_style set (not 'off') becomes ONE 3D cleave instead of its 2D drawing: the cleave lives
   on its own clock, draws its own 3D shapes (blade arcs, glowing ground cracks, heaving rock slabs, light geysers, debris,
   dust, shock rings, embers) and hits every enemy its parts touch. The 2D instance it came from is neither drawn nor
   hit-tested (fx3d.js skips it). Daniel's picks: FX in FX Studio 3D + the world side in World Studio 3D, REAL world damage
   (fissures / trenches / craters cut into the planet and scenery cut through, planet.js planetCleave + world3d.js, settings
   section "Cleaves" in World Studio 3D), colour configurable.
   Styles (cv_style):
     rift    Rift Cleave: an overhead cut slams down in front; a glowing fissure races forward along the ground and splits
             open, light geysers burst out of it, rock slabs tilt up on both sides, side cracks branch off
     plough  Tectonic Crescent: a crescent fin half-buried in the ground ploughs forward, throwing up a bow wave of slabs
             that crash down behind it; leaves a molten furrow
     cross   Shatter Cross: an X cross-slash on the target; the X slams into the ground: cross-shaped crater, radial cracks,
             a ring of slabs heaves up then sinks, a dust ring rolls out
     reap    Horizon Reap: a wide flat sweep round the caster; its pressure wave runs out in an arc, cutting pillars, trees
             and crystals clean through on a slant (the tops slide off) and blowing dust in a fan
     heaven  Heaven Splitter (finisher): light gathers in the sky over the cut line, a giant blade of light drops along it
             and cleaves a canyon; a wall of light, huge slabs, debris thrown high, embers drifting
   Every cast is seeded (crack paths, branches, slabs, geysers, timing) so no two look alike (chaos like a flame).
   Timeline: cv_delay_ms after the effect starts, then the style's own beats, cv_speed_pct faster / slower.
   Colour (cv_color): effect = the effect's own colour (Look panel), fighter = the fighter's palette colour, custom = cv_rgb;
   cv_core = the white-hot core; rocks (cv_rock): auto = the planet's ground colour in the game (dark stone in the studio),
   or custom cv_rock_rgb.
   Units: metres, y up; the planet bend is applied in the shaders (uBend = World3D.BEND). */
(function (G) {
const THREE = G.THREE, TAU = Math.PI * 2, D2R = Math.PI / 180;
const STYLES = ['off', 'rift', 'plough', 'cross', 'reap', 'heaven'];
const STYLE_NAMES = {off: 'Off', rift: 'Rift Cleave', plough: 'Tectonic Crescent', cross: 'Shatter Cross', reap: 'Horizon Reap', heaven: 'Heaven Splitter'};
const COLORS = ['effect', 'fighter', 'custom'], ROCKS = ['auto', 'custom'], AIMS = ['target', 'facing'], FROMS = ['auto', 'caster', 'target'];
/* cv_cut (Daniel 2026-12-07: "more like how it looks in the ground when characters have slashed their sword across it, the
   sharp lines through the ground"): gash = each crack is a razor-thin, dead-straight carved cut with a hot edge (Gash
   below), the big parts toned down (slabs 30 %, debris 40 %, geysers 30 %, craters 40 %: raise them again here);
   fissure = the wide wandering glowing crack of the first version. */
const CUTS = ['gash', 'fissure'];
const DEF = {cv_style: 'off', cv_len_m: 12, cv_size_pct: 100, cv_speed_pct: 100, cv_delay_ms: 0, cv_chaos_pct: 100, cv_slabs_pct: 30,
  cv_debris_pct: 40, cv_glow_pct: 100, cv_cut: 'gash', cv_cut_w_pct: 100, cv_hot_s: 1.4, cv_geyser_pct: 30, cv_crater_pct: 40, cv_linger_ms: 900, cv_arc_deg: 200, cv_aim: 'target', cv_from: 'auto', cv_color: 'effect',
  cv_rgb: '#ff7a2a', cv_core: '#ffffff', cv_rock: 'auto', cv_rock_rgb: '#4a4450', cv_world: true, cv_world_pct: 100, cv_shake: 8};
const RANGE = {cv_len_m: [1, 80], cv_size_pct: [20, 400], cv_speed_pct: [10, 400], cv_delay_ms: [0, 10000], cv_chaos_pct: [0, 300],
  cv_slabs_pct: [0, 400], cv_debris_pct: [0, 400], cv_glow_pct: [0, 300], cv_linger_ms: [0, 20000], cv_arc_deg: [20, 360],
  cv_world_pct: [10, 400], cv_shake: [0, 60], cv_cut_w_pct: [10, 500], cv_hot_s: [0, 30], cv_geyser_pct: [0, 400], cv_crater_pct: [0, 400]};
const ENUM = {cv_style: STYLES, cv_color: COLORS, cv_rock: ROCKS, cv_aim: AIMS, cv_from: FROMS, cv_cut: CUTS};
const HEX = /^#[0-9a-f]{6}$/i;
function num(v, d) { v = +v; return isFinite(v) ? v : d; }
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
// is this effect (fx) with its fx3d cfg (c) a 3D ground cleave?
function isCleave(fx, c) { return !!(fx && c && c.cv_style && c.cv_style !== 'off' && STYLES.indexOf(c.cv_style) > 0 && c.render !== 'card'); }

const clamp = (x, a, b) => Math.max(a == null ? 0 : a, Math.min(b == null ? 1 : b, x));
const sm = x => { x = clamp(x); return x * x * (3 - 2 * x); };
const eOut = x => 1 - Math.pow(1 - clamp(x), 3);
const lerp = (a, b, t) => a + (b - a) * t;
function rng(seed) { let s = (seed >>> 0) || 1; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const UP = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
const FLAT = {x: 0, y: 0, z: 0, w: 0};
const bendRef = () => (G.World3D && G.World3D.BEND) || FLAT;

/* ---------------------------------------------------------------- shaders (cel look + the planet bend) */
const BEND_GLSL = [
  'uniform vec4 uBend;',
  'vec3 bendP( vec3 p ) {',
  '  if ( uBend.w <= 0.0 ) return p;',
  '  vec2 d = p.xz - uBend.xz; float r = length( d ); if ( r < 1e-5 ) return p;',
  '  float th = r / uBend.w, rr = uBend.w + p.y; vec2 dir = d / r;',
  '  return vec3( uBend.x + dir.x * sin( th ) * rr, cos( th ) * rr - uBend.w, uBend.z + dir.y * sin( th ) * rr );',
  '}'].join('\n');
// instanced rocks / slabs: three light bands, a glow on the shadow side (lit from the crack), inverted-hull ink
const CVS = ['uniform float uInk; uniform float uInflate;', BEND_GLSL, 'attribute vec3 aSmooth;', 'varying float vF; varying vec3 vCol; varying float vD;',
  'void main() {',
  '  mat4 im = modelMatrix * instanceMatrix; vec4 wp = im * vec4( position, 1.0 );',
  '  vec3 wn = normalize( mat3( im ) * normal + vec3( 1e-6 ) );',
  '  if ( uInk > 0.5 ) wp.xyz += normalize( mat3( im ) * aSmooth + vec3( 1e-6 ) ) * uInflate;',
  '  vec3 bp = bendP( wp.xyz ), bn = normalize( bendP( wp.xyz + wn * 0.05 ) - bp );',
  '  vec4 mv = viewMatrix * vec4( bp, 1.0 ); vF = dot( bn, normalize( vec3( -0.35, 0.85, 0.4 ) ) ) * 0.5 + 0.5; vD = -mv.z;',
  '#ifdef USE_INSTANCING_COLOR', '  vCol = instanceColor;', '#else', '  vCol = vec3( 1.0 );', '#endif',
  '  gl_Position = projectionMatrix * mv; }'].join('\n');
const CFS = ['uniform vec3 uCol; uniform vec3 uShade; uniform vec3 uHi; uniform vec3 uInkCol; uniform vec3 uGlow; uniform float uGlowK; uniform float uInk; uniform float uAlpha;',
  'varying float vF; varying vec3 vCol; varying float vD;',
  'void main() { float nf = smoothstep( 0.35, 1.8, vD ); if ( nf <= 0.0 ) discard;',
  '  if ( uInk > 0.5 ) { gl_FragColor = vec4( uInkCol, uAlpha * nf ); return; }',
  '  vec3 c = vF > 0.74 ? uHi : vF > 0.45 ? uCol : mix( uShade, uGlow, uGlowK * vCol.g );',
  '  gl_FragColor = vec4( c * vCol.r, uAlpha * nf ); }'].join('\n');
// additive light (geysers, rings, sparks, embers): mode 0 flat, mode 1 a light column (bright at the foot, fading up)
const GVS = [BEND_GLSL, 'varying vec2 vUv; varying vec3 vCol; varying float vD;',
  'void main() { vUv = uv;',
  '#ifdef USE_INSTANCING', '  mat4 im = modelMatrix * instanceMatrix;', '#else', '  mat4 im = modelMatrix;', '#endif',
  '  vec4 wp = im * vec4( position, 1.0 ); vec4 mv = viewMatrix * vec4( bendP( wp.xyz ), 1.0 ); vD = -mv.z;',
  '#ifdef USE_INSTANCING_COLOR', '  vCol = instanceColor;', '#else', '  vCol = vec3( 1.0 );', '#endif',
  '  gl_Position = projectionMatrix * mv; }'].join('\n');
const GFS = ['uniform vec3 uCol; uniform vec3 uCore; uniform float uMode; uniform float uA; varying vec2 vUv; varying vec3 vCol; varying float vD;',
  'void main() { float nf = smoothstep( 0.35, 1.8, vD ); vec3 c = uCol; float a = uA;',
  '  if ( uMode > 0.5 ) { float k = 1.0 - vUv.y; float rim = abs( fract( vUv.x * 2.0 ) - 0.5 ) * 2.0; c = mix( uCol, uCore, step( 0.62, k ) * step( 0.35, rim ) ); a *= pow( k, 1.6 ); }',
  '  gl_FragColor = vec4( c * vCol * a * nf, 1.0 ); }'].join('\n');
// ribbons (blade arcs, ground cracks): u along (0 = head), v across; core on the centre line (uEdge 0) or on the v = 1 edge (1)
const SVS = ['attribute vec2 aUV; attribute float aA; varying vec2 vUV; varying float vA; varying float vD;', BEND_GLSL,
  'void main() { vUV = aUV; vA = aA; vec4 wp = modelMatrix * vec4( position, 1.0 ); vec4 mv = viewMatrix * vec4( bendP( wp.xyz ), 1.0 ); vD = -mv.z; gl_Position = projectionMatrix * mv; }'].join('\n');
const SFS = ['uniform vec3 uCol; uniform vec3 uShade; uniform vec3 uCore; uniform float uCoreW; uniform float uAlpha; uniform float uEdge; varying vec2 vUV; varying float vA; varying float vD;',
  'void main() { float a = uAlpha * vA * smoothstep( 0.35, 1.8, vD ); if ( a <= 0.003 ) discard;',
  '  float v = clamp( vUV.y, 0.0, 1.0 ), e = uEdge > 0.5 ? v : 1.0 - abs( v * 2.0 - 1.0 );',
  '  vec3 c = e > 1.0 - uCoreW ? uCore : e > 0.3 ? uCol : uShade;',
  '  gl_FragColor = vec4( c, a ); }'].join('\n');

function smoothAttr(g) { const p = g.attributes.position, a = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { _a.set(p.getX(i), p.getY(i), p.getZ(i)); if (_a.lengthSq() < 1e-9) _a.set(0, 1, 0); _a.normalize(); a[i * 3] = _a.x; a[i * 3 + 1] = _a.y; a[i * 3 + 2] = _a.z; }
  g.setAttribute('aSmooth', new THREE.BufferAttribute(a, 3)); return g; }
let GEO = null;
function geos() {
  if (GEO) return GEO;
  const rock = smoothAttr(new THREE.DodecahedronGeometry(1, 0));
  const slab = smoothAttr(new THREE.BoxGeometry(1, 1, 1).toNonIndexed()); slab.computeVertexNormals();
  const shard = smoothAttr(new THREE.OctahedronGeometry(1, 0));
  const dust = smoothAttr(new THREE.IcosahedronGeometry(1, 0));
  const cone = new THREE.CylinderGeometry(0.55, 1, 1, 12, 1, true); cone.translate(0, 0.5, 0);
  const ring = new THREE.RingGeometry(0.86, 1, 48); ring.rotateX(-Math.PI / 2);
  const bit = new THREE.OctahedronGeometry(1, 0);
  return (GEO = {rock, slab, shard, dust, cone, ring, bit});
}
function celMat(ink, alpha, depthWrite) {
  return new THREE.ShaderMaterial({vertexShader: CVS, fragmentShader: CFS,
    uniforms: {uCol: {value: new THREE.Color()}, uShade: {value: new THREE.Color()}, uHi: {value: new THREE.Color()}, uInkCol: {value: new THREE.Color(0.02, 0.022, 0.035)},
      uGlow: {value: new THREE.Color()}, uGlowK: {value: 0}, uInk: {value: ink ? 1 : 0}, uInflate: {value: 0.03}, uAlpha: {value: alpha}, uBend: {value: bendRef()}},
    side: ink ? THREE.BackSide : THREE.FrontSide, transparent: alpha < 0.99, depthWrite: depthWrite !== false});
}
function glowMat(col, core, mode) {
  return new THREE.ShaderMaterial({vertexShader: GVS, fragmentShader: GFS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: {uCol: {value: col.clone()}, uCore: {value: core.clone()}, uMode: {value: mode || 0}, uA: {value: 1}, uBend: {value: bendRef()}}});
}
function stripMat(col, shade, core, coreW, alpha, edge, add) {
  return new THREE.ShaderMaterial({vertexShader: SVS, fragmentShader: SFS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: {uCol: {value: col.clone()}, uShade: {value: shade.clone()}, uCore: {value: core.clone()}, uCoreW: {value: coreW}, uAlpha: {value: alpha}, uEdge: {value: edge ? 1 : 0}, uBend: {value: bendRef()}}});
}

/* ---------------------------------------------------------------- a ribbon: N points x 2 (outer O, inner I) */
const STRIP_MAX = 160;
function Strip(scene, mat, order) {
  const g = new THREE.BufferGeometry(), pos = new Float32Array(STRIP_MAX * 6), uv = new Float32Array(STRIP_MAX * 4), al = new Float32Array(STRIP_MAX * 2), ix = new Uint16Array((STRIP_MAX - 1) * 6);
  for (let i = 0; i < STRIP_MAX - 1; i++) { const a = 2 * i; ix.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], i * 6); }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('aUV', new THREE.BufferAttribute(uv, 2).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('aA', new THREE.BufferAttribute(al, 1).setUsage(THREE.DynamicDrawUsage));
  g.setIndex(new THREE.BufferAttribute(ix, 1)); g.setDrawRange(0, 0); this.g = g; this.mat = mat;
  this.m = new THREE.Mesh(g, mat); this.m.frustumCulled = false; this.m.renderOrder = order || 6; scene.add(this.m); this.n = 0;
}
Strip.prototype.begin = function () { this.n = 0; };
Strip.prototype.push = function (O, I, u, a) {
  if (this.n >= STRIP_MAX) return; const k = this.n++, P = this.g.attributes.position.array, UV = this.g.attributes.aUV.array, A = this.g.attributes.aA.array;
  P[k * 6] = O.x; P[k * 6 + 1] = O.y; P[k * 6 + 2] = O.z; P[k * 6 + 3] = I.x; P[k * 6 + 4] = I.y; P[k * 6 + 5] = I.z;
  UV[k * 4] = u; UV[k * 4 + 1] = 1; UV[k * 4 + 2] = u; UV[k * 4 + 3] = 0; A[k * 2] = a; A[k * 2 + 1] = a;
};
Strip.prototype.end = function () { const g = this.g; g.attributes.position.needsUpdate = g.attributes.aUV.needsUpdate = g.attributes.aA.needsUpdate = true; g.setDrawRange(0, this.n > 1 ? (this.n - 1) * 6 : 0); };
Strip.prototype.dispose = function () { if (this.m.parent) this.m.parent.remove(this.m); this.g.dispose(); this.mat.dispose(); };

/* ---------------------------------------------------------------- a pool of instanced bits (rocks, slabs, light, dust)
   item: {p, v, q, w (spin axis), wr (rad/s), s (Vector3 scale), age, life, g (gravity m/s²), drag, ground (bounces on gy),
   grow (s: grows in), out (s: shrinks out), col (Color tint), fn(it, age) = own animation (sets it.p / it.q / it.k), stretch} */
function Pool(scene, geo, mat, inkMat, max, order) {
  this.max = max; this.items = [];
  this.mesh = new THREE.InstancedMesh(geo, mat, max); this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  this.col = new THREE.InstancedBufferAttribute(new Float32Array(max * 3).fill(1), 3); this.col.setUsage(THREE.DynamicDrawUsage); this.mesh.instanceColor = this.col;
  this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.renderOrder = order || 5; scene.add(this.mesh);
  if (inkMat) { this.ink = new THREE.InstancedMesh(geo, inkMat, max); this.ink.instanceMatrix = this.mesh.instanceMatrix; this.ink.instanceColor = this.col;
    this.ink.count = 0; this.ink.frustumCulled = false; this.ink.renderOrder = (order || 5) - 1; scene.add(this.ink); }
}
Pool.prototype.add = function (o) {
  if (this.items.length >= this.max) this.items.shift();
  const it = Object.assign({v: new THREE.Vector3(), q: new THREE.Quaternion(), w: null, wr: 0, s: new THREE.Vector3(1, 1, 1), age: 0, life: 1, g: 0, drag: 0, ground: false,
    grow: 0, out: 0.25, col: new THREE.Color(1, 1, 1), k: 1}, o);
  if (!it.p) it.p = new THREE.Vector3(); this.items.push(it); return it;
};
Pool.prototype.update = function (dt, gy) {
  let n = 0; const keep = [];
  for (const it of this.items) {
    it.age += dt; if (it.age >= it.life) continue; keep.push(it);
    if (it.fn) it.fn(it, it.age);
    else {
      if (it.g) it.v.y -= it.g * dt; if (it.drag) it.v.multiplyScalar(Math.max(0, 1 - it.drag * dt));
      it.p.addScaledVector(it.v, dt);
      if (it.ground && it.p.y < gy + it.s.y * 0.35) { it.p.y = gy + it.s.y * 0.35; if (it.v.y < 0) it.v.y *= -0.32; it.v.x *= 0.55; it.v.z *= 0.55; it.wr *= 0.6; }
      if (it.w && it.wr) { _q.setFromAxisAngle(it.w, it.wr * dt); it.q.premultiply(_q); }
      if (it.stretch) { const sp = it.v.length(); if (sp > 0.01) { _a.copy(it.v).multiplyScalar(1 / sp); it.q.setFromUnitVectors(UP, _a); } it.s.y = it.s.x * (1 + sp * it.stretch); }
    }
    let k = it.k; if (it.grow > 0) k *= eOut(it.age / it.grow); if (it.out > 0) k *= clamp((it.life - it.age) / it.out);
    if (it.growTo) k *= 1 + it.growTo * it.age / it.life;
    _s.copy(it.s).multiplyScalar(Math.max(1e-4, k)); _m.compose(it.p, it.q, _s); this.mesh.setMatrixAt(n, _m);
    const f = it.fadeCol ? clamp((it.life - it.age) / it.fadeCol) : 1; this.col.setXYZ(n, it.col.r * f, it.col.g * (it.fadeG ? f : 1), it.col.b * f); n++;
  }
  this.items = keep; this.mesh.count = n; if (this.ink) this.ink.count = n;
  this.mesh.instanceMatrix.needsUpdate = true; this.col.needsUpdate = true; return n;
};
Pool.prototype.setVisible = function (v) { this.mesh.visible = v; if (this.ink) this.ink.visible = v; };
Pool.prototype.dispose = function () { [this.mesh, this.ink].forEach(m => { if (m && m.parent) m.parent.remove(m); }); };

/* ---------------------------------------------------------------- a razor gash: the slash carved into the ground
   (Daniel 2026-12-07). A thin, dead-sharp cut along a growing line of ground points: a slit with needle-tapered ends that
   opens white-hot inside and goes black, its two edges glowing white-hot -> the slash colour -> ember red -> cold over hot_s
   (each point by its own age, so the heat runs along the cut behind the blade), soft scorch either side, a thin line of
   dust and a few sparks as it is cut. Shared: fx3d.js (weapon swing slashes that reach the ground, one gash per stroke) and
   the cleaves (cv_cut gash). Drawn on the ground (planet bend in the shader); the real cut into the planet is dug
   separately (world3d.js cleaveOp 'dig', kind 'gash').
   o = {scene, col (Color), core (Color, '' = white), hot_s, fade_s (stays, then fades over FADE), scorch 0..1, dust 0..1,
        sparks 0..1, dirt (Color), seed} ; add(p (ground point, its y = the ground), hw (half width m)) ; close() ; tick(dt) -> alive */
const GASH_MAX = 320, GASH_FADE = 0.8;
const GVS2 = ['attribute vec4 aC; varying vec4 vC; varying float vD;', BEND_GLSL,
  'void main() { vC = aC; vec4 wp = modelMatrix * vec4( position, 1.0 ); vec4 mv = viewMatrix * vec4( bendP( wp.xyz ), 1.0 ); vD = -mv.z; gl_Position = projectionMatrix * mv; }'].join('\n');
const GFS2 = ['varying vec4 vC; varying float vD;',
  'void main() { float a = vC.a * smoothstep( 0.25, 1.2, vD ); if ( a <= 0.003 ) discard; gl_FragColor = vec4( vC.rgb, a ); }'].join('\n');
// a ribbon whose two rows carry their own colour + alpha
function CBand(scene, add, order) {
  const g = new THREE.BufferGeometry(), pos = new Float32Array(GASH_MAX * 6), col = new Float32Array(GASH_MAX * 8), ix = new Uint16Array((GASH_MAX - 1) * 6);
  for (let i = 0; i < GASH_MAX - 1; i++) { const a = 2 * i; ix.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], i * 6); }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('aC', new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage));
  g.setIndex(new THREE.BufferAttribute(ix, 1)); g.setDrawRange(0, 0); this.g = g;
  this.mat = new THREE.ShaderMaterial({vertexShader: GVS2, fragmentShader: GFS2, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, uniforms: {uBend: {value: bendRef()}}});
  this.m = new THREE.Mesh(g, this.mat); this.m.frustumCulled = false; this.m.renderOrder = order; scene.add(this.m); this.n = 0;
}
CBand.prototype.begin = function () { this.n = 0; };
CBand.prototype.push = function (O, cO, aO, I, cI, aI) {
  if (this.n >= GASH_MAX) return; const k = this.n++, P = this.g.attributes.position.array, C = this.g.attributes.aC.array;
  P[k * 6] = O.x; P[k * 6 + 1] = O.y; P[k * 6 + 2] = O.z; P[k * 6 + 3] = I.x; P[k * 6 + 4] = I.y; P[k * 6 + 5] = I.z;
  C[k * 8] = cO.r; C[k * 8 + 1] = cO.g; C[k * 8 + 2] = cO.b; C[k * 8 + 3] = aO; C[k * 8 + 4] = cI.r; C[k * 8 + 5] = cI.g; C[k * 8 + 6] = cI.b; C[k * 8 + 7] = aI;
};
CBand.prototype.end = function () { const g = this.g; g.attributes.position.needsUpdate = g.attributes.aC.needsUpdate = true; g.setDrawRange(0, this.n > 1 ? (this.n - 1) * 6 : 0); };
CBand.prototype.dispose = function () { if (this.m.parent) this.m.parent.remove(this.m); this.g.dispose(); this.mat.dispose(); };
const INK = new THREE.Color(0.018, 0.014, 0.024), ASH = new THREE.Color(0.07, 0.055, 0.05), EMBER = new THREE.Color(0.55, 0.07, 0.02), WHITE = new THREE.Color(1, 1, 1);
const _gc = new THREE.Color(), _gc2 = new THREE.Color(), _gO = new THREE.Vector3(), _gI = new THREE.Vector3(), _gT = new THREE.Vector3(), _gS = new THREE.Vector3();
function Gash(o) {
  this.o = o; this.pts = []; this.t = 0; this.closed = false; this.R = rng(o.seed || 1); this.L = 0;
  this.col = (o.col || new THREE.Color(1, 0.5, 0.2)).clone(); this.core = o.core ? o.core.clone() : WHITE.clone();
  this.hot = Math.max(0.05, num(o.hot_s, 1.4)); this.fade = Math.max(0, num(o.fade_s, 6));
  const sc = o.scene; this.slit = new CBand(sc, false, 7); this.sc1 = new CBand(sc, false, 6); this.sc2 = new CBand(sc, false, 6);
  this.h1 = new CBand(sc, true, 8); this.h2 = new CBand(sc, true, 8); this.bands = [this.slit, this.sc1, this.sc2, this.h1, this.h2];
  const Gm = geos(), dirt = o.dirt || new THREE.Color(0x8a7a66), dm = celMat(false, 0.5, false);
  dm.uniforms.uCol.value.copy(dirt).lerp(WHITE, 0.3); dm.uniforms.uShade.value.copy(dirt).multiplyScalar(0.8); dm.uniforms.uHi.value.copy(dirt).lerp(WHITE, 0.5);
  const lm = glowMat(this.col.clone().lerp(this.core, 0.4), this.core, 0); this.mats = [dm, lm];
  this.dust = new Pool(sc, Gm.dust, dm, null, 60, 7); this.lights = new Pool(sc, Gm.bit, lm, null, 90, 8); this.pools = [this.dust, this.lights];
}
Gash.prototype.lastT = function () { return this.pts.length ? this.pts[this.pts.length - 1].t : this.t; };
Gash.prototype.add = function (p, hw) {
  const L = this.pts[this.pts.length - 1]; if (this.closed || this.pts.length >= GASH_MAX) return false;
  if (L) { const d = Math.hypot(p.x - L.p.x, p.z - L.p.z); if (d < 0.07) return false; this.L += d; }
  const R = this.R, q = {p: p.clone(), hw: Math.max(0.01, hw), t: this.t, s: this.L, j: 0.95 + 0.1 * R()}; this.pts.push(q);
  const o = this.o, gy = p.y;
  if (R() < 0.3 * num(o.dust, 1)) { const s = (0.05 + 0.08 * R()) * (0.7 + hw * 4);
    this.dust.add({p: p.clone().setY(gy + s * 0.3), v: new THREE.Vector3((R() - 0.5) * 0.8, 0.35 + 0.6 * R(), (R() - 0.5) * 0.8), drag: 2, s: new THREE.Vector3(s, s * 0.7, s), growTo: 1.2, grow: 0.08, life: 0.5 + 0.5 * R(), out: 0.35,
      q: new THREE.Quaternion().setFromEuler(new THREE.Euler(R() * 3, R() * 3, R() * 3)), col: new THREE.Color(1, 1, 1)}); }
  if (R() < 0.35 * num(o.sparks, 1)) for (let i = 0; i < 1 + (R() < 0.4 ? 1 : 0); i++) { _a.set(R() - 0.5, 0.7 + R(), R() - 0.5).normalize(); const s = 0.02 + 0.025 * R();
    this.lights.add({p: p.clone().setY(gy + 0.05), v: _a.clone().multiplyScalar(3 + 5 * R()), g: 14, drag: 1.2, s: new THREE.Vector3(s, s, s), stretch: 0.08, life: 0.2 + 0.3 * R(), out: 0.15, col: new THREE.Color(1, 1, 1)}); }
  return true;
};
Gash.prototype.close = function () { this.closed = true; };
Gash.prototype.alive = function () { return this.t < this.lastT() + this.fade + GASH_FADE || this.pools.some(p => p.items.length); };
Gash.prototype.tick = function (dt) {
  this.t += dt; const P = this.pts, n = P.length, t = this.t, o = this.o;
  const f = 1 - clamp((t - this.lastT() - this.fade) / GASH_FADE), L = this.L, tap = clamp(L * 0.28, 0.04, 0.9), scK = num(o.scorch, 1);
  this.bands.forEach(b => b.begin());
  if (n > 1 && f > 0) for (let i = 0; i < n; i++) {
    const q = P[i], a = q.t > t ? 0 : (t - q.t), open = clamp(a / 0.05);
    const nx = P[Math.min(n - 1, i + 1)].p, px = P[Math.max(0, i - 1)].p; _gT.set(nx.x - px.x, 0, nx.z - px.z); if (_gT.lengthSq() < 1e-10) _gT.set(1, 0, 0); _gT.normalize();
    _gS.crossVectors(_gT, UP).normalize();
    const taper = Math.pow(clamp(Math.min(q.s / tap, (L - q.s) / tap)), 0.85), w = q.hw * taper * open * q.j, y = q.p.y;
    // heat of this point: white-hot -> slash colour -> ember -> cold
    const h = clamp(a / this.hot), heat = Math.pow(1 - h, 1.25);
    if (h < 0.15) _gc.copy(this.core).lerp(this.col, h / 0.15); else _gc.copy(this.col).lerp(EMBER, (h - 0.15) / 0.85);
    // slit: hot inside at first, then black
    _gc2.copy(_gc).lerp(INK, sm(a / (this.hot * 0.35 + 0.05)));
    _gO.copy(q.p).addScaledVector(_gS, w); _gO.y = y + 0.03; _gI.copy(q.p).addScaledVector(_gS, -w); _gI.y = y + 0.03;
    this.slit.push(_gO, _gc2, 0.97 * f, _gI, _gc2, 0.97 * f);
    // scorch either side
    const sw = w + q.hw * 1.8 * taper;
    _gO.copy(q.p).addScaledVector(_gS, w); _gO.y = y + 0.02; _gI.copy(q.p).addScaledVector(_gS, sw); _gI.y = y + 0.02; this.sc1.push(_gO, ASH, 0.32 * scK * f, _gI, ASH, 0);
    _gO.copy(q.p).addScaledVector(_gS, -w); _gO.y = y + 0.02; _gI.copy(q.p).addScaledVector(_gS, -sw); _gI.y = y + 0.02; this.sc2.push(_gO, ASH, 0.32 * scK * f, _gI, ASH, 0);
    // hot edges
    const ew = w + Math.max(0.015, q.hw * 0.7) * taper * (1 + 0.8 * heat), ha = heat * f * open;
    _gO.copy(q.p).addScaledVector(_gS, w * 0.8); _gO.y = y + 0.035; _gI.copy(q.p).addScaledVector(_gS, ew); _gI.y = y + 0.035; this.h1.push(_gO, _gc, ha, _gI, _gc, 0);
    _gO.copy(q.p).addScaledVector(_gS, -w * 0.8); _gO.y = y + 0.035; _gI.copy(q.p).addScaledVector(_gS, -ew); _gI.y = y + 0.035; this.h2.push(_gO, _gc, ha, _gI, _gc, 0);
  }
  this.bands.forEach(b => b.end());
  const gy = n ? P[n - 1].p.y : 0; this.pools.forEach(p => p.update(dt, gy));
  return this.alive();
};
Gash.prototype.setVisible = function (v) { this.bands.forEach(b => { b.m.visible = v; }); this.pools.forEach(p => p.setVisible(v)); };
Gash.prototype.dispose = function () { this.bands.forEach(b => b.dispose()); this.pools.forEach(p => p.dispose()); this.mats.forEach(m => m.dispose()); };

/* ---------------------------------------------------------------- one cleave
   o = {runner, inst, ctx, c (fx3d cfg), rgb [0..255] (the effect's colour), palette {body, accent}, S (world spawn),
   X (lane forward), seed, scene (optional: World Studio 3D), world (optional: fn(op, args) instead of planetCleave)} */
function Cleave(o) {
  const cf = norm(o.c); this.o = o; this.cf = cf; this.inst = o.inst; this.fx = (o.inst && o.inst.fx) || {battle: {}}; this.seed = (o.seed >>> 0) || 1;
  this.t = 0; this.T = 0; this.R = rng(this.seed); this.sz = cf.cv_size_pct / 100; this.spd = cf.cv_speed_pct / 100; this.ch = cf.cv_chaos_pct / 100;
  this.glowK = cf.cv_glow_pct / 100; this.slabK = cf.cv_slabs_pct / 100; this.debK = cf.cv_debris_pct / 100; this.L = cf.cv_len_m; this.linger = cf.cv_linger_ms / 1000;
  this.scene = o.scene || (o.runner && o.runner.o.scene); this.hitSeen = {}; this.hitLast = {}; this.ev = []; this.upd = []; this.arcs = []; this.cracks = []; this.endT = 1;
  this.started = false; this.shown = true;
  // colours
  const pal = o.palette || {}, own = new THREE.Color((o.rgb ? o.rgb[0] : 255) / 255, (o.rgb ? o.rgb[1] : 122) / 255, (o.rgb ? o.rgb[2] : 42) / 255);
  this.col = cf.cv_color === 'custom' ? new THREE.Color(cf.cv_rgb) : cf.cv_color === 'fighter' && pal.body ? new THREE.Color(pal.body) : own;
  this.core = new THREE.Color(cf.cv_core); this.deep = this.col.clone().multiplyScalar(0.35);
  let rock = cf.cv_rock === 'custom' ? new THREE.Color(cf.cv_rock_rgb) : null;
  if (!rock) { let p = null; try { p = typeof G.planetPalette === 'function' ? G.planetPalette() : null; } catch (err) { p = null; } rock = new THREE.Color(p && p.rock ? p.rock[0] : 0x4a4450); if (p && p.dirt) this.dirt = new THREE.Color(p.dirt); }
  this.rock = rock; this.dirt = this.dirt || rock.clone().lerp(new THREE.Color(0x8a7a66), 0.35);
  // meshes
  const sc = this.scene, Gm = geos();
  const rm = celMat(false, 1), rk = celMat(true, 1); this.mats = [rm, rk];
  [rm, rk].forEach(m => { const u = m.uniforms; u.uCol.value.copy(rock); u.uShade.value.copy(rock).multiplyScalar(0.5); u.uHi.value.copy(rock).multiplyScalar(1.35).lerp(new THREE.Color(1, 1, 1), 0.08);
    u.uGlow.value.copy(this.col).lerp(this.core, 0.25); u.uGlowK.value = 0.85 * Math.min(1, this.glowK); });
  const dm = celMat(false, 0.55, false); dm.uniforms.uCol.value.copy(this.dirt).lerp(new THREE.Color(1, 1, 1), 0.25); dm.uniforms.uShade.value.copy(this.dirt).multiplyScalar(0.8); dm.uniforms.uHi.value.copy(this.dirt).lerp(new THREE.Color(1, 1, 1), 0.45); this.mats.push(dm);
  const lm = glowMat(this.col.clone().lerp(this.core, 0.35), this.core, 0), cm = glowMat(this.col, this.core, 1), gm = glowMat(this.col.clone().lerp(this.core, 0.2), this.core, 0); this.mats.push(lm, cm, gm);
  gm.uniforms.uA.value = 0.85;
  this.slabs = new Pool(sc, Gm.slab, rm, rk, 160, 5); this.rocks = new Pool(sc, Gm.rock, rm, rk, 220, 5);
  this.dust = new Pool(sc, Gm.dust, dm, null, 120, 7); this.lights = new Pool(sc, Gm.bit, lm, null, 320, 8);
  this.cones = new Pool(sc, Gm.cone, cm, null, 48, 8); this.rings = new Pool(sc, Gm.ring, gm, null, 24, 8);
  this.pools = [this.slabs, this.rocks, this.dust, this.lights, this.cones, this.rings]; this.strips = [];
  // the frame: ground, origin, forward
  this.gy = num(o.ctx && o.ctx.groundY, 0); this.F = new THREE.Vector3(0, 0, 1); this.Rt = new THREE.Vector3(1, 0, 0); this.Cg = new THREE.Vector3(); this.Tg = new THREE.Vector3(); this.hasT = false;
  this.aim(o.ctx);
  if (cf.cv_delay_ms <= 0) this.start();
}
Cleave.prototype.aim = function (ctx) {
  const o = this.o; if (!ctx) return;
  this.gy = num(ctx.groundY, this.gy); this.Cg.set(ctx.centre.x, this.gy, ctx.centre.z);
  const tc = ctx.target && ctx.target.centre; this.hasT = !!tc;
  if (this.cf.cv_aim === 'target' && tc) { this.F.set(tc.x - ctx.centre.x, 0, tc.z - ctx.centre.z); }
  else if (o.X) this.F.set(o.X.x, 0, o.X.z);
  if (this.F.lengthSq() < 1e-6) this.F.set(0, 0, 1); this.F.normalize(); this.Rt.crossVectors(this.F, UP).normalize();
  if (tc) this.Tg.set(tc.x, this.gy, tc.z); else this.Tg.copy(this.Cg).addScaledVector(this.F, 6 * this.sz);
};
Cleave.prototype.start = function () {
  if (this.started) return; this.started = true; this.t0 = this.t;
  const st = this.cf.cv_style; try { (BUILD[st] || BUILD.rift).call(this); } catch (err) { console.error('cleave3d build', err); }
};
Cleave.prototype.at = function (t, fn) { this.ev.push({t, fn}); this.ev.sort((a, b) => a.t - b.t); };
Cleave.prototype.rr = function (a, b) { return a + (b - a) * this.R(); };
Cleave.prototype.loc = function (out, base, x, y, z) { return out.copy(base).addScaledVector(this.Rt, x).addScaledVector(UP, y).addScaledVector(this.F, z); };
Cleave.prototype.shake = function (px) { const R = this.o.runner; if (px > 0 && R && R.host && R.host.shake) try { R.host.shake(px * this.cf.cv_shake / 8); } catch (err) { /* studio */ } };
// the world side (planet.js planetCleave in the game, World Studio 3D's own hook); never in FX Studio 3D (no planet)
Cleave.prototype.world = function (op, a) {
  if (!this.cf.cv_world) return null; const fn = this.o.world || (typeof G.planetCleave === 'function' ? G.planetCleave : null); if (!fn) return null;
  if (op === 'crater') { const k = this.cf.cv_crater_pct / 100; if (k <= 0) return null; a = Object.assign({}, a, {r: a.r * k}); }
  try { return fn(op, Object.assign({pct: this.cf.cv_world_pct / 100, dmg: this.dmg(1), col: '#' + this.col.getHexString()}, a)); } catch (err) { console.error('cleave3d world', err); return null; }
};
Cleave.prototype.dmg = function (mul) { const b = this.fx.battle || {}; return b.deals_damage === false ? 0 : Math.max(0, +b.damage || 0) * (mul || 1) * ((this.inst && this.inst.ab_g) || 1); };

/* ---------------------------------------------------------------- hits: each part (key) hits each enemy once (or every
   rehit_ticks when set); a defended contact (dodge, parry, blink) is not used up */
Cleave.prototype.hit = function (key, test, mul, dir) {
  const R = this.o.runner, ctx = this.ctx, b = this.fx.battle; if (!R || !ctx || !b || !b.deals_damage || !(this.inst)) return;
  const en = ctx.enemies || []; if (!en.length || !((b.armed == null ? 1 : +b.armed) >= 0.5)) return;
  const seen = this.hitSeen[key] || (this.hitSeen[key] = new Set()), last = this.hitLast[key] || (this.hitLast[key] = new Map()), every = +b.rehit_ticks || 0, tk = this.tickN || 0;
  for (const e of en) {
    if (!e || !e.centre) continue;
    if (every > 0) { const l = last.get(e.ref); if (l != null && tk - l < every) continue; } else if (seen.has(e.ref)) continue;
    const d = test(e); if (!d) continue;
    const gm = (this.inst && this.inst.ab_g) || 1, X = this.o.X || this.F;
    R.curEnemy = e; R.defended = 0; R.landed = 0; R._ebDir = d;
    try { R.host.onHit(this.inst, (+b.damage || 0) * mul * gm, d.x * X.x + d.z * X.z, -d.y, (+b.knockback || 0) * mul * gm); } catch (err) { console.error('cleave3d hit', err); }
    R._ebDir = null; R.curEnemy = null;
    if (R.defended > 0 && !R.landed) continue;
    seen.add(e.ref); last.set(e.ref, tk);
  }
};
// horizontal distance from p to the segment a-b (+ t along it)
function segDist(p, a, b) { const dx = b.x - a.x, dz = b.z - a.z, L = dx * dx + dz * dz, t = L > 1e-9 ? clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / L) : 0;
  return Math.hypot(p.x - (a.x + dx * t), p.z - (a.z + dz * t)); }

/* ---------------------------------------------------------------- blade arcs
   spec: {C centre, E1, E2 (plane basis), r, th (thickness), a0 -> a1 (rad), t (start), sw (sweep s), hold, out, key, mul,
   reachY (hit depth off the plane, m)} */
Cleave.prototype.arc = function (s) {
  const sc = this.scene, sh = this.deep.clone().multiplyScalar(0.5);
  s.body = new Strip(sc, stripMat(this.col, sh, this.core, 0.34, 0.95, true, false), 7); s.bloom = new Strip(sc, stripMat(this.col, this.deep, this.core, 0.2, 0.32 * this.glowK, true, true), 8);
  this.strips.push(s.body, s.bloom); s.N = new THREE.Vector3().crossVectors(s.E1, s.E2).normalize(); this.arcs.push(s);
  this.endT = Math.max(this.endT, s.t + s.sw + s.hold + s.out); return s;
};
Cleave.prototype.arcPt = function (s, a, r, out) { return out.copy(s.C).addScaledVector(s.E1, Math.cos(a) * r).addScaledVector(s.E2, Math.sin(a) * r); };
Cleave.prototype.drawArc = function (s) {
  const T = this.T; s.body.begin(); s.bloom.begin();
  if (T >= s.t && T <= s.t + s.sw + s.hold + s.out) {
    const p = eOut((T - s.t) / s.sw), head = lerp(s.a0, s.a1, p), q = clamp((T - s.t - s.sw - s.hold) / Math.max(0.01, s.out));
    const tail = lerp(s.a0, s.a1, q * p), fade = 1 - q * q, n = 34, off = (s.lift || 0) * q;
    for (let k = 0; k <= n; k++) {
      const f = k / n, a = lerp(tail, head, f), tp = Math.max(0.06, Math.pow(Math.sin(Math.PI * clamp(f * 0.92 + 0.04)), 0.7)), u = 1 - f;
      const O = this.arcPt(s, a, s.r + off, _a), I = this.arcPt(s, a, s.r + off - s.th * tp, _b), al = (u < 0.25 ? 1 : u < 0.6 ? 0.8 : 0.5) * fade;
      s.body.push(O, I, u, al);
      const O2 = this.arcPt(s, a, s.r + off + s.th * 0.35 * tp, _c), I2 = this.arcPt(s, a, s.r + off - s.th * 1.5 * tp, _d); s.bloom.push(O2, I2, u, fade);
    }
    // hits while it cuts: within the band, in front of the plane's depth, inside the swept angle
    if (T <= s.t + s.sw + 0.04 && s.key) {
      const sg = s.a1 >= s.a0 ? 1 : -1, sw = Math.abs(head - s.a0);
      this.hit(s.key, e => {
        _a.copy(e.centre).sub(s.C); const dz = Math.abs(_a.dot(s.N)); if (dz > (s.reachY || 1.1) + (e.r || 0.4)) return null;
        const x = _a.dot(s.E1), y = _a.dot(s.E2), rad = Math.hypot(x, y); if (Math.abs(rad - (s.r - s.th * 0.5)) > s.th * 0.5 + (e.r || 0.4) + 0.35) return null;
        let d = (Math.atan2(y, x) - s.a0) * sg; while (d < -Math.PI) d += TAU; while (d > Math.PI) d -= TAU; if (d < -0.25 || d > sw + 0.25) return null;
        const a = Math.atan2(y, x); return new THREE.Vector3().addScaledVector(s.E1, -Math.sin(a) * sg).addScaledVector(s.E2, Math.cos(a) * sg).normalize();
      }, s.mul || 1);
    }
  }
  s.body.end(); s.bloom.end();
};
// an arc whose chord runs P1 -> P2 in the plane (E1, E2 through P1), bulging out by `bulge` m (+ = toward E2 x chord side)
Cleave.prototype.arcThrough = function (P1, P2, bulge, Np, o) {
  const chord = _a.copy(P2).sub(P1), L = chord.length(), ex = chord.clone().normalize(), ey = new THREE.Vector3().crossVectors(Np, ex).normalize();
  const h = Math.max(0.05, Math.abs(bulge)), r = (L * L / 4 + h * h) / (2 * h), sgn = bulge >= 0 ? 1 : -1;
  const mid = P1.clone().addScaledVector(ex, L / 2), C = mid.addScaledVector(ey, -sgn * (r - h));
  const E1 = P1.clone().sub(C).normalize(), E2 = new THREE.Vector3().crossVectors(Np, E1).normalize();
  const v2 = P2.clone().sub(C), a1 = Math.atan2(v2.dot(E2), v2.dot(E1));
  return this.arc(Object.assign({C, E1, E2, r, a0: 0, a1}, o));
};

/* ---------------------------------------------------------------- ground cracks
   spec: {S start (ground), dir, len, w (half width), speed (m/s), t (start), amp (zig m), branches, key, mul, lift (rad),
   slabs (0..), slabSize, geysers (chance per m), dig {w, depth, kind}, endCrater (m), both (opens from the middle both
   ways)} -> polyline with an open time per point */
Cleave.prototype.crack = function (s) {
  const R = this.R, gash = this.cf.cv_cut === 'gash', ch = this.ch * (gash ? 0.12 : 1), seg = 0.45, n = Math.max(2, Math.min(STRIP_MAX - 2, Math.ceil(s.len / seg))), side = new THREE.Vector3().crossVectors(s.dir, UP).normalize();
  const pts = [], open = []; let off = 0, vel = 0;
  for (let i = 0; i <= n; i++) {
    const f = i / n; vel += (R() - 0.5) * 0.9 * ch; vel *= 0.72; off += vel * seg; off *= 0.94; if (R() < 0.08 * ch) off += (R() - 0.5) * 0.6 * ch;
    const p = s.S.clone().addScaledVector(s.dir, f * s.len).addScaledVector(side, off * (s.amp || 1) * Math.sin(Math.PI * Math.min(1, f * 4 + 0.05)));
    p.y = this.gy; pts.push(p);
    const d = s.both ? Math.abs(f - 0.5) * s.len : f * s.len; open.push(s.t + d / s.speed * (1 + 0.15 * (R() - 0.5) * ch));
  }
  for (let i = 1; i < open.length; i++) if (!s.both) open[i] = Math.max(open[i], open[i - 1] + 0.001);
  const cr = Object.assign({pts, open, side, n, strip: null, br: [], dug: -1, ch: null, chB: null}, s);
  if (gash) {   // razor gash (cv_cut): carved, not a glowing fissure; every main crack is cut into the ground for real
    cr.hw = s.w * 0.3 * this.cf.cv_cut_w_pct / 100; cr.gash = this.newGash(); cr.gI = 0;
    cr.dig = {w: cr.hw * 1.3, depth: 3, kind: 'gash', glow: false};
  } else {
  cr.strip = new Strip(this.scene, stripMat(this.col, new THREE.Color(0.03, 0.025, 0.04), this.core, 0.28, 1, false, false), 4); this.strips.push(cr.strip);
  cr.glow = new Strip(this.scene, stripMat(this.col, this.deep, this.core, 0.15, 0.3 * this.glowK, false, true), 8); this.strips.push(cr.glow); }
  // side branches: split off seeded points, own (thinner) paths
  const nb = Math.round((s.branches || 0) * (0.6 + 0.8 * R()));
  for (let b = 0; b < nb; b++) {
    const i0 = 2 + Math.floor(R() * (n - 3)), sg = R() < 0.5 ? -1 : 1, ang = sg * (0.5 + 0.7 * R()), dd = s.dir.clone().applyAxisAngle(UP, ang), bl = (0.8 + 2.4 * R()) * this.sz * (s.brLen || 1);
    const m = Math.max(2, Math.ceil(bl / 0.35)), bp = [], bo = [];
    let p = pts[i0].clone(), dv = dd.clone();
    for (let j = 0; j <= m; j++) { bp.push(p.clone()); bo.push(open[i0] + j * 0.35 / (s.speed * 0.7)); dv.applyAxisAngle(UP, (R() - 0.5) * 0.7 * ch).normalize(); p = p.clone().addScaledVector(dv, 0.35); }
    const bw = s.w * (0.35 + 0.25 * R());
    if (gash) { cr.br.push({pts: bp, open: bo, w: bw, hw: bw * 0.3 * this.cf.cv_cut_w_pct / 100, gash: this.newGash(), gI: 0}); continue; }   // a hairline cut beside the main one
    const st = new Strip(this.scene, stripMat(this.col, new THREE.Color(0.03, 0.025, 0.04), this.core, 0.22, 0.9, false, false), 4); this.strips.push(st);
    cr.br.push({pts: bp, open: bo, w: bw, strip: st});
  }
  // slab specs: pairs along the crack (both sides), spawned as the crack opens there
  cr.slabSpec = []; const sk = (s.slabs == null ? 1 : s.slabs) * this.slabK;
  if (sk > 0) { const step = Math.max(1, Math.round(1.6 / seg / Math.min(3, sk)));
    for (let i = 1; i < n; i += step) for (const sg of [-1, 1]) if (R() < 0.85) cr.slabSpec.push({i, sg, size: (s.slabSize || 1) * this.sz * (0.55 + 0.75 * R()) * (0.6 + 0.6 * Math.sin(Math.PI * i / n)), tilt: (s.tilt || 0.6) * (0.55 + 0.75 * R()), r: R()}); }
  cr.geyserAt = []; const gk = (s.geysers || 0) * Math.min(1, this.cf.cv_geyser_pct / 100); if (gk > 0) for (let i = 2; i < n; i += 3) if (R() < gk) cr.geyserAt.push({i, d: R() * 0.12, h: (3 + 5 * R()) * this.sz * (s.gH || 1), r: R()});
  this.cracks.push(cr); const tEnd = Math.max.apply(null, open); cr.tEnd = tEnd; this.endT = Math.max(this.endT, tEnd + this.linger + 1.2);
  return cr;
};
Cleave.prototype.drawCrack = function (cr, dt) {
  if (cr.gash) {   // razor gash: points join the carved cut as the crack opens there
    const feed = (o) => { while (o.gI < o.pts.length && o.open[o.gI] <= this.T) { const i = o.gI++, n = o.pts.length - 1;
      o.gash.add(o.pts[i], o.hw * (0.85 + 0.3 * Math.sin(i * 1.3 + this.seed))); } };
    feed(cr); cr.br.forEach(feed);
  }
  const T = this.T, life = cr.tEnd + this.linger, fade = 1 - sm((T - life) / 0.7), y = this.gy + 0.04;
  const draw = (pts, open, w, strip, glow) => { strip.begin(); if (glow) glow.begin(); if (fade <= 0 || T < Math.min.apply(null, open) - 0.01) { strip.end(); if (glow) glow.end(); return; }
    const n = pts.length - 1;
    for (let i = 0; i <= n; i++) {
      const k = clamp((T - open[i]) / 0.07), p = pts[i], q = pts[Math.min(n, i + 1)], o = pts[Math.max(0, i - 1)];
      _c.copy(q).sub(o).setY(0); if (_c.lengthSq() < 1e-9) _c.copy(cr.dir); _c.normalize(); _d.crossVectors(_c, UP).normalize();
      const ww = w * k * (1 - 0.65 * Math.pow(i / n, 2)) * (0.85 + 0.3 * Math.sin(i * 1.7 + this.seed)) * (cr.both ? 1 - 0.5 * Math.pow(Math.abs(i / n - 0.5) * 2, 2) : 1);
      _a.copy(p).addScaledVector(_d, ww); _a.y = y; _b.copy(p).addScaledVector(_d, -ww); _b.y = y; strip.push(_a, _b, i / n, k > 0 ? fade : 0);
      if (glow) { _a.copy(p).addScaledVector(_d, ww * 2.6); _a.y = y + 0.02; _b.copy(p).addScaledVector(_d, -ww * 2.6); _b.y = y + 0.02; glow.push(_a, _b, i / n, k > 0 ? fade * (0.6 + 0.4 * Math.sin(T * 23 + i)) : 0); }
    }
    strip.end(); if (glow) glow.end(); };
  if (!cr.gash) { draw(cr.pts, cr.open, cr.w, cr.strip, cr.glow); cr.br.forEach(b => draw(b.pts, b.open, b.w, b.strip, null)); }
  // newly opened stretch: hits, slabs, geysers, sparks, digging
  const newly = []; for (let i = 0; i < cr.pts.length; i++) if (cr.open[i] <= T && !(cr.seenI || (cr.seenI = new Uint8Array(cr.pts.length)))[i]) { cr.seenI[i] = 1; newly.push(i); }
  if (newly.length) {
    if (cr.key) { const lo = Math.max(0, Math.min.apply(null, newly) - 1), hiI = Math.min(cr.pts.length - 1, Math.max.apply(null, newly));
      this.hit(cr.key, e => { if (e.centre.y - this.gy > 2.8 + (e.r || 0.4)) return null;
        for (let i = lo; i < hiI; i++) if (segDist(e.centre, cr.pts[i], cr.pts[i + 1]) < cr.w * 2 + (e.r || 0.4) + 0.45) {
          const d = cr.dir.clone(); d.addScaledVector(UP, Math.tan(cr.lift || 0.6)).normalize(); return d; }
        return null; }, cr.mul || 1); }
    for (const i of newly) {
      const p = cr.pts[i];
      if (this.R() < 0.55 * this.debK) this.sparks(p, 2 + Math.round(3 * this.R()), 4 + 6 * this.R(), cr.dir);
      if (this.R() < 0.25 * this.debK) this.rubble(p, 1 + Math.round(2 * this.R()), 3 + 4 * this.R(), null, 0.12);
      if (this.R() < 0.18 * this.debK) this.puff(p, 0.7 * this.sz, cr.dir);
    }
    cr.slabSpec.forEach(sp => { if (!sp.done && cr.seenI[sp.i]) { sp.done = 1; this.slab(cr, sp); } });
    cr.geyserAt.forEach(g => { if (!g.done && cr.seenI[g.i]) { g.done = 1; const p = cr.pts[g.i]; this.at(T + g.d, () => this.geyser(p, g.h, 0.25 + 0.3 * g.r, 0.45 + 0.3 * g.r, cr.key ? cr.key + '_g' : null, cr.mul || 1)); } });
    // dig the real ground (planet.js / World Studio 3D) in pieces of ~2 m, chained into one trench
    if (cr.dig) { const opened = []; for (let i = 0; i < cr.pts.length; i++) if (cr.seenI[i]) opened.push(i);
      const doDig = (a, b, key) => { if (b - a < 1) return; const pts = cr.pts.slice(a, b + 1).map(p => [p.x, p.z]); cr[key] = this.world('dig', {pts, w: cr.dig.w, depth: cr.dig.depth, kind: cr.dig.kind || 'trench', glow: cr.dig.glow, chain: cr[key]}) || cr[key]; };
      if (!cr.both) { const top = opened.length ? opened[opened.length - 1] : -1, from = Math.max(0, cr.dug);
        if (top - from >= 4 || (top === cr.pts.length - 1 && top > from)) { doDig(from, top, 'ch'); cr.dug = top; } }
      else { const mid = Math.floor(cr.n / 2); let lo2 = mid, hi2 = mid; while (lo2 > 0 && cr.seenI[lo2 - 1]) lo2--; while (hi2 < cr.n && cr.seenI[hi2 + 1]) hi2++;
        const pd = cr.dugB == null ? mid : cr.dugB, nd = cr.dug < 0 ? mid : cr.dug;
        if (hi2 - nd >= 4 || (hi2 === cr.n && hi2 > nd)) { doDig(nd, hi2, 'ch'); cr.dug = hi2; }
        if (pd - lo2 >= 4 || (lo2 === 0 && lo2 < pd)) { doDig(lo2, pd, 'chB'); cr.dugB = lo2; } } }
    if (cr.endCrater && cr.seenI[cr.n] && !cr.craterDone) { cr.craterDone = 1; const p = cr.pts[cr.n]; this.world('crater', {x: p.x, z: p.z, r: cr.endCrater}); this.burst(p, cr.endCrater * 1.6, 1); }
  }
};

/* ---------------------------------------------------------------- parts */
// one rock slab heaving up beside a crack: hinged at its outer edge, the crack-side edge rises, holds, sinks back
Cleave.prototype.slab = function (cr, sp) {
  const p = cr.pts[sp.i], q = cr.pts[Math.min(cr.n, sp.i + 1)], o = cr.pts[Math.max(0, sp.i - 1)], t = q.clone().sub(o).setY(0).normalize();
  const out = new THREE.Vector3().crossVectors(t, UP).normalize().multiplyScalar(sp.sg), len = 0.9 * sp.size + 0.3, wid = (0.7 + 0.5 * sp.r) * sp.size + 0.25, thk = 0.22 * sp.size + 0.12;
  const H = p.clone().addScaledVector(out, cr.w * 0.7 + len); H.y = this.gy; const rise = 0.09 + 0.05 * sp.r, hold = (cr.hold || 0.35) + this.linger * 0.5 + 0.25 * sp.r, sink = 0.55;
  const Y = new THREE.Vector3(), X = new THREE.Vector3(), Dv = new THREE.Vector3(), M = new THREE.Matrix4();
  this.slabs.add({life: rise + hold + sink, out: 0, s: new THREE.Vector3(len, thk, wid), col: new THREE.Color(0.9 + 0.2 * sp.r, 1, 1), fn: (it, age) => {
    const k = age < rise ? eOut(age / rise) * (1 + 0.12 * Math.sin(age / rise * Math.PI)) : age < rise + hold ? 1 - 0.06 * (age - rise) / hold : 1 - sm((age - rise - hold) / sink);
    const tl = sp.tilt * k, dn = age > rise + hold ? sm((age - rise - hold) / sink) * thk * 1.6 : 0;
    Dv.copy(out).multiplyScalar(-Math.cos(tl)).addScaledVector(UP, Math.sin(tl)); Y.copy(UP).multiplyScalar(Math.cos(tl)).addScaledVector(out, Math.sin(tl));
    X.crossVectors(Y, t).normalize(); M.makeBasis(X, Y, t); it.q.setFromRotationMatrix(M);
    it.p.copy(H).addScaledVector(Dv, len / 2).addScaledVector(Y, -thk * 0.5); it.p.y -= dn; it.k = 1;
    it.col.g = Math.max(0, 1 - age / (rise + hold + 0.4)); }});
  if (this.R() < 0.6 * this.debK) this.rubble(p.clone().addScaledVector(out, cr.w), 2, 3.5, out, 0.1);
};
Cleave.prototype.sparks = function (p, n, sp, dir) {
  for (let i = 0; i < n; i++) { _a.set(this.R() - 0.5, 0.6 + this.R(), this.R() - 0.5).normalize(); if (dir) _a.addScaledVector(dir, 0.6 * this.R()).normalize();
    const s = 0.03 + 0.04 * this.R(); this.lights.add({p: p.clone().setY(this.gy + 0.08), v: _a.clone().multiplyScalar(sp * (0.6 + 0.8 * this.R())), g: 14, drag: 1.2, s: new THREE.Vector3(s, s, s), stretch: 0.09, life: 0.3 + 0.35 * this.R(), out: 0.2, col: new THREE.Color(1, 1, 1)}); }
};
Cleave.prototype.embers = function (p, n, spread, up) {
  for (let i = 0; i < n; i++) { const s = 0.035 + 0.05 * this.R(), q = p.clone().add(_a.set((this.R() - 0.5) * spread, this.R() * 0.6, (this.R() - 0.5) * spread));
    this.lights.add({p: q, v: new THREE.Vector3((this.R() - 0.5) * 1.2, (up || 1.5) * (0.4 + this.R()), (this.R() - 0.5) * 1.2), g: -0.2, drag: 0.6, s: new THREE.Vector3(s, s, s), wr: 6, w: new THREE.Vector3(0.3, 1, 0.2).normalize(),
      life: 1.2 + 1.6 * this.R(), out: 0.6, grow: 0.15, col: new THREE.Color(1, 0.85 + 0.15 * this.R(), 0.7)}); }
};
Cleave.prototype.rubble = function (p, n, sp, dir, size) {
  n = Math.round(n * this.debK); for (let i = 0; i < n; i++) { const s = (size || 0.14) * this.sz * (0.6 + 0.9 * this.R());
    _a.set(this.R() - 0.5, 0.8 + 0.8 * this.R(), this.R() - 0.5).normalize(); if (dir) _a.addScaledVector(dir, 0.8).normalize();
    this.rocks.add({p: p.clone().setY(this.gy + s), v: _a.clone().multiplyScalar(sp * (0.6 + 0.7 * this.R())), g: 22, ground: true, s: new THREE.Vector3(s, s * (0.6 + 0.5 * this.R()), s), w: new THREE.Vector3(this.R() - 0.5, this.R() - 0.5, this.R() - 0.5).normalize(), wr: 10 * (this.R() - 0.5),
      life: 1.0 + 1.0 * this.R(), out: 0.3, col: new THREE.Color(0.85 + 0.3 * this.R(), 0.4 + 0.6 * this.R(), 1)}); }
};
Cleave.prototype.puff = function (p, size, dir) {
  const s = size * (0.7 + 0.6 * this.R()), v = new THREE.Vector3((this.R() - 0.5) * 1.6, 0.6 + 0.8 * this.R(), (this.R() - 0.5) * 1.6); if (dir) v.addScaledVector(dir, 1.2);
  this.dust.add({p: p.clone().setY(this.gy + s * 0.4), v, drag: 1.6, s: new THREE.Vector3(s, s * 0.8, s), growTo: 1.4, grow: 0.12, life: 0.8 + 0.6 * this.R(), out: 0.45,
    q: new THREE.Quaternion().setFromEuler(new THREE.Euler(this.R() * 3, this.R() * 3, this.R() * 3)), col: new THREE.Color(1, 1, 1)});
};
Cleave.prototype.ring = function (p, r, life, y) {
  const it = this.rings.add({p: p.clone().setY((y == null ? this.gy : y) + 0.06), life, out: 0, fadeCol: life, s: new THREE.Vector3(0.1, 1, 0.1), col: new THREE.Color(1, 1, 1)});
  it.fn = (o, age) => { const k = eOut(age / life); o.s.set(0.2 + r * k, 1, 0.2 + r * k); };
};
// a column of light out of the ground; hits what stands in it (key)
Cleave.prototype.geyser = function (p, h, r, life, key, mul) {
  const gp = this.cf.cv_geyser_pct / 100; if (gp <= 0) return; h *= Math.min(1.6, 0.35 + 0.65 * gp); r *= Math.min(1.4, 0.5 + 0.5 * gp);
  const P = p.clone().setY(this.gy);
  this.cones.add({p: P, life, out: 0, fadeCol: life * 0.7, s: new THREE.Vector3(r, 0.01, r), col: new THREE.Color(1, 1, 1).multiplyScalar(this.glowK), fn: (o, age) => {
    const k = eOut(age / (life * 0.35)); o.s.set(r * (1 - 0.4 * age / life), h * k, r * (1 - 0.4 * age / life)); }});
  this.sparks(P, 4, 7, null); this.embers(P, 2, r * 2, 2);
  if (this.R() < 0.6) this.ring(P, r * 4, 0.35);
  if (key) this.hit(key, e => (Math.hypot(e.centre.x - P.x, e.centre.z - P.z) < r + (e.r || 0.4) + 0.2 && e.centre.y - this.gy < h) ? new THREE.Vector3(0, 1, 0).addScaledVector(this.F, 0.3).normalize() : null, mul || 1);
};
Cleave.prototype.burst = function (p, r, k) {
  this.ring(p, r * 1.3, 0.45); this.ring(p, r * 0.8, 0.3, this.gy + 0.25); this.sparks(p, Math.round(10 * k), 9, null); this.rubble(p, Math.round(6 * k), 6, null, 0.18);
  for (let i = 0; i < 4 * k; i++) this.puff(p.clone().add(_a.set((this.R() - 0.5) * r, 0, (this.R() - 0.5) * r)), 0.9 * this.sz, null);
};

/* ---------------------------------------------------------------- the five styles (this = Cleave, T = 0 at the start) */
const BUILD = {
  rift() {
    const sz = this.sz, I = this.loc(new THREE.Vector3(), this.Cg, 0, 0, 1.6 * sz), L = this.L;
    // the overhead cut: vertical plane (forward, up), from up-behind down into the ground in front
    const C = this.loc(new THREE.Vector3(), this.Cg, 0, 1.15 * sz, 0.5 * sz), sideTilt = (this.R() - 0.5) * 0.35 * this.ch;
    const E1 = this.F.clone(), E2 = UP.clone().addScaledVector(this.Rt, sideTilt).normalize();
    this.arc({C, E1, E2, r: 2.1 * sz, th: 0.75 * sz, a0: 1.9, a1: -0.62, t: 0, sw: 0.12, hold: 0.16, out: 0.3, key: 'cut', mul: 0.6, reachY: 1.0});
    this.at(0.1, () => { this.burst(I, 1.4 * sz, 1); this.shake(10); this.world('crater', {x: I.x, z: I.z, r: 0.9 * sz}); });
    this.crack({S: I, dir: this.F.clone(), len: L, w: 0.32 * sz, speed: 42, t: 0.1, amp: 1.0 * sz, branches: 6, key: 'rift', mul: 1, lift: 0.95, slabs: 1, slabSize: 1, tilt: 0.75, geysers: 0.55,
      dig: {w: 0.5 * sz, depth: 1.7, kind: 'trench', glow: true}, endCrater: 1.2 * sz});
    this.at(0.1 + L / 42 + 0.05, () => { const E = I.clone().addScaledVector(this.F, L); this.geyser(E, 7.5 * sz, 0.7 * sz, 0.7, 'rift_end', 0.8); this.shake(7);
      this.world('hitline', {ax: I.x, az: I.z, bx: E.x, bz: E.z, r: 0.9 * sz, mul: 1.2}); });
  },
  plough() {
    const sz = this.sz, L = this.L, v = 17, t0 = 0.08, dur = L / v, R = 1.45 * sz;
    const S = this.loc(new THREE.Vector3(), this.Cg, 0, 0, 1.2 * sz), fin = {C: S.clone(), E1: this.F.clone(), E2: UP.clone(), r: R, th: 0.7 * sz, a0: -0.25, a1: 3.0, t: t0, sw: 0.1, hold: dur, out: 0.35};
    fin.lift = 0; this.arc(fin); const fin2 = this.arc({C: S.clone(), E1: this.F.clone(), E2: UP.clone(), r: R * 0.62, th: 0.35 * sz, a0: -0.1, a1: 2.6, t: t0 + 0.04, sw: 0.1, hold: dur, out: 0.3});
    const furrow = this.crack({S, dir: this.F.clone(), len: L, w: 0.42 * sz, speed: v, t: t0, amp: 0.25 * sz, branches: 2, brLen: 0.6, slabs: 0, geysers: 0, dig: {w: 0.8 * sz, depth: 0.9, kind: 'trench', glow: true}, endCrater: 1.3 * sz});
    void furrow; let lastD = 0;
    this.upd.push((T) => {
      const u = clamp((T - t0) / dur); if (T < t0 || u >= 1 && this._pdone) return; const d = u * L, C = S.clone().addScaledVector(this.F, d);
      fin.C.copy(C).setY(this.gy - 0.25 * sz); fin2.C.copy(C).setY(this.gy - 0.1 * sz);
      // the bow wave: slabs flipped up and out on both sides, rocks + dust
      while (lastD + 0.7 <= d) { lastD += 0.7; const P = S.clone().addScaledVector(this.F, lastD + R * 0.6);
        for (const sg of [-1, 1]) if (this.R() < 0.9 * Math.min(1, this.slabK)) { const out = this.Rt.clone().multiplyScalar(sg), s = (0.35 + 0.45 * this.R()) * sz;
          const vel = out.clone().multiplyScalar(2.5 + 3 * this.R()).addScaledVector(UP, 5 + 4 * this.R()).addScaledVector(this.F, 2 + 3 * this.R());
          this.slabs.add({p: P.clone().addScaledVector(out, 0.7 * sz).setY(this.gy + 0.1), v: vel, g: 24, ground: true, s: new THREE.Vector3(s * 1.4, s * 0.35, s), w: this.F.clone().multiplyScalar(-sg), wr: 7 + 5 * this.R(),
            life: 1.3 + 0.6 * this.R(), out: 0.4, col: new THREE.Color(1, 1, 1)}); }
        this.rubble(P, 2, 6, this.F, 0.12); this.puff(P.clone().addScaledVector(this.Rt, (this.R() - 0.5) * 1.5 * sz), 0.8 * sz, this.F); this.sparks(P, 3, 6, this.F); }
      this.hit('fin', e => (Math.hypot(e.centre.x - C.x, e.centre.z - C.z) < R + (e.r || 0.4) && e.centre.y - this.gy < R + 0.6) ? this.F.clone().addScaledVector(UP, 0.9).normalize() : null, 1);
      if (u >= 1 && !this._pdone) { this._pdone = 1; this.burst(C, 1.8 * sz, 1.4); this.shake(9); for (let i = 0; i < 5; i++) this.geyser(C.clone().add(_a.set((this.R() - 0.5) * 2 * sz, 0, (this.R() - 0.5) * 2 * sz)), (2 + 2 * this.R()) * sz, 0.3 * sz, 0.5, null);
        this.world('hitline', {ax: S.x, az: S.z, bx: C.x, bz: C.z, r: R * 0.7, mul: 1}); }
    });
    this.endT = Math.max(this.endT, t0 + dur + 2);
  },
  cross() {
    const sz = this.sz, useT = this.cf.cv_from === 'target' || (this.cf.cv_from === 'auto' && this.hasT), P0 = (useT ? this.Tg : this.loc(new THREE.Vector3(), this.Cg, 0, 0, 3 * sz)).clone().setY(this.gy);
    const M = P0.clone().setY(this.gy + 1.05 * sz), h = 1.75 * sz, Np = this.F.clone();   // the slashes lie in the plane facing the caster
    const D1 = this.Rt.clone().addScaledVector(UP, 1).normalize(), D2 = this.Rt.clone().multiplyScalar(-1).addScaledVector(UP, 1).normalize(), jit = () => (this.R() - 0.5) * 0.25 * this.ch;
    const s1a = M.clone().addScaledVector(D2, h).addScaledVector(UP, jit()), s1b = M.clone().addScaledVector(D2, -h);
    const s2a = M.clone().addScaledVector(D1, h).addScaledVector(UP, jit()), s2b = M.clone().addScaledVector(D1, -h);
    this.arcThrough(s1a, s1b, 0.55 * sz, Np, {th: 0.6 * sz, t: 0, sw: 0.09, hold: 0.32, out: 0.12, key: 'x1', mul: 0.45, reachY: 1.2});
    this.arcThrough(s2a, s2b, -0.55 * sz, Np, {th: 0.6 * sz, t: 0.15, sw: 0.09, hold: 0.17, out: 0.12, key: 'x2', mul: 0.45, reachY: 1.2});
    this.at(0.02, () => this.sparks(M, 6, 6, null)); this.at(0.17, () => this.sparks(M, 6, 6, null));
    this.at(0.44, () => {   // the X slams into the ground
      this.shake(14); this.burst(P0, 3.2 * sz, 1.8);
      for (const d of [this.F.clone().add(this.Rt).normalize(), this.F.clone().sub(this.Rt).normalize()]) for (const sg of [-1, 1]) {
        const dir = d.clone().multiplyScalar(sg); this.crack({S: P0.clone().addScaledVector(dir, 0.3 * sz), dir, len: 3.6 * sz * (0.85 + 0.3 * this.R()), w: 0.3 * sz, speed: 30, t: 0.44, amp: 0.35 * sz, branches: 1, key: null,
          slabs: 0.5, slabSize: 0.9, tilt: 0.8, geysers: 0.3, gH: 0.6, dig: {w: 0.42 * sz, depth: 1.4, kind: 'trench', glow: true}}); }
      for (let k = 0; k < 7; k++) { const a = (k + this.R() * 0.6) / 7 * TAU, dir = this.F.clone().applyAxisAngle(UP, a);
        this.crack({S: P0.clone().addScaledVector(dir, 0.6 * sz), dir, len: (1.2 + 1.3 * this.R()) * sz, w: 0.12 * sz, speed: 22, t: 0.46 + 0.05 * this.R(), amp: 0.3 * sz, branches: 0, slabs: 0, geysers: 0}); }
      // a ring of slabs heaving up round the crater, tilted outward, then sinking
      const n = Math.round(12 * Math.min(2.5, this.slabK)); for (let k = 0; k < n; k++) {
        const a = (k + this.R() * 0.7) / n * TAU, out = this.F.clone().applyAxisAngle(UP, a), rad = (1.4 + 1.6 * this.R()) * sz, s = (0.6 + 0.6 * this.R()) * sz, hold = 0.3 + this.linger * 0.5, rise = 0.1, tl = 0.5 + 0.6 * this.R();
        const t = out.clone().cross(UP).normalize(), H = P0.clone().addScaledVector(out, rad + s), X = new THREE.Vector3(), Y = new THREE.Vector3(), Dv = new THREE.Vector3(), Mt = new THREE.Matrix4(), len = s * 1.3, thk = s * 0.35;
        this.slabs.add({life: rise + hold + 0.6, out: 0, s: new THREE.Vector3(len, thk, s * 1.2), fn: (it, age) => {
          const kk = age < rise ? eOut(age / rise) : age < rise + hold ? 1 : 1 - sm((age - rise - hold) / 0.6), ang = tl * kk;
          Dv.copy(out).multiplyScalar(-Math.cos(ang)).addScaledVector(UP, Math.sin(ang)); Y.copy(UP).multiplyScalar(Math.cos(ang)).addScaledVector(out, Math.sin(ang));
          X.crossVectors(Y, t).normalize(); Mt.makeBasis(X, Y, t); it.q.setFromRotationMatrix(Mt); it.p.copy(H).addScaledVector(Dv, len / 2).addScaledVector(Y, -thk * 0.5);
          if (age > rise + hold) it.p.y -= sm((age - rise - hold) / 0.6) * thk * 1.6; it.col.g = Math.max(0, 1 - age / (rise + hold)); }}); }
      for (let k = 0; k < 18; k++) { const a = k / 18 * TAU, d = this.F.clone().applyAxisAngle(UP, a); this.puff(P0.clone().addScaledVector(d, 1.4 * sz), 0.8 * sz, d.multiplyScalar(2.2)); }
      this.geyser(P0, 6 * sz, 0.9 * sz, 0.55, null);
      this.hit('slam', e => Math.hypot(e.centre.x - P0.x, e.centre.z - P0.z) < 3.2 * sz + (e.r || 0.4) && e.centre.y - this.gy < 3 ? UP.clone().addScaledVector(_a.set(e.centre.x - P0.x, 0, e.centre.z - P0.z).normalize(), 0.4).normalize() : null, 1.2);
      this.world('crater', {x: P0.x, z: P0.z, r: 1.8 * sz}); this.world('scorch', {x: P0.x, z: P0.z, r: 3 * sz}); this.world('blast', {x: P0.x, z: P0.z, r: 3.6 * sz, mul: 1});
    });
    this.endT = Math.max(this.endT, 0.44 + 2.2 + this.linger);
  },
  reap() {
    const sz = this.sz, arc = this.cf.cv_arc_deg * D2R, sg = this.R() < 0.5 ? 1 : -1, y = 1.0 * sz, C = this.Cg.clone().setY(this.gy + y), r0 = 2.3 * sz, L = Math.max(this.L, r0 + 1);
    const E1 = this.F.clone(), E2 = this.Rt.clone().multiplyScalar(-sg);   // flat plane; sweeps from one side round the front to the other
    const tilt = (this.R() - 0.5) * 0.18 * this.ch; E2.addScaledVector(UP, tilt).normalize();
    this.arc({C, E1, E2, r: r0, th: 0.8 * sz, a0: -arc / 2, a1: arc / 2, t: 0, sw: 0.16, hold: 0.12, out: 0.28, key: 'reap', mul: 0.8, reachY: 0.9});
    // the pressure wave: a thin flat band running out in the swept arc
    const v = 30, t0 = 0.12, dur = (L - r0) / v; let rPrev = r0, nextDust = r0;
    const wave = {C: C.clone(), E1, E2, r: r0, th: 0.22 * sz, a0: -arc / 2, a1: arc / 2, t: t0, sw: 0.02, hold: dur, out: 0.05};
    this.arc(wave);
    this.upd.push((T) => {
      if (T < t0) return; const u = clamp((T - t0) / dur), r = lerp(r0, L, u), f = 1 - u;
      wave.r = r; wave.th = (0.22 + 0.5 * u) * sz; wave.C.y = this.gy + y * (1 - 0.6 * u); wave.body.mat.uniforms.uAlpha.value = 0.9 * f; wave.bloom.mat.uniforms.uAlpha.value = 0.35 * f * this.glowK;
      if (u >= 1) { wave.hold = 0; return; }
      // wind and dust along the front
      while (nextDust <= r) { nextDust += 1.1; for (let k = 0; k < 3; k++) { const a = (this.R() - 0.5) * arc, d = E1.clone().multiplyScalar(Math.cos(a)).addScaledVector(E2, Math.sin(a)).setY(0).normalize();
          const P = this.Cg.clone().addScaledVector(d, nextDust); if (this.R() < 0.6 * this.debK) this.puff(P, 0.55 * sz, d.clone().multiplyScalar(2)); if (this.R() < 0.4) this.sparks(P, 1, 5, d); } }
      this.hit('wave', e => { _a.set(e.centre.x - C.x, 0, e.centre.z - C.z); const d = _a.length(); if (d < rPrev - 0.6 - (e.r || 0.4) || d > r + (e.r || 0.4) + 0.4 || e.centre.y - this.gy > 3) return null;
        const a = Math.atan2(_a.dot(E2), _a.dot(E1)); if (Math.abs(a) > arc / 2 + 0.15) return null; return _a.clone().normalize().addScaledVector(UP, 0.35).normalize(); }, 0.6);
      this.world('slice', {x: C.x, z: C.z, fx: E1.x, fz: E1.z, sx: E2.x, sz: E2.z, r0: rPrev, r1: r, arc, y: y, mul: 1.4});
      rPrev = r;
    });
    this.endT = Math.max(this.endT, t0 + dur + 1.2);
  },
  heaven() {
    const sz = this.sz, L = Math.max(4, this.L), S = this.loc(new THREE.Vector3(), this.Cg, 0, 0, 1.5 * sz), E = S.clone().addScaledVector(this.F, L), Mid = S.clone().lerp(E, 0.5);
    const tDrop = 0.62, Hs = 24 * sz;
    // light gathering in the sky over the line; a faint guide line on the ground
    for (let k = 0; k < 3; k++) this.at(0.05 + k * 0.12, () => { this.ring(Mid, (6 + 5 * k) * sz, 0.6, this.gy + Hs + k * 1.5); this.embers(Mid.clone().setY(this.gy + Hs - 2), 6, L * 0.6, -2); });
    const guide = new Strip(this.scene, stripMat(this.col, this.deep, this.core, 0.5, 0.5, false, true), 8); this.strips.push(guide);
    this.upd.push((T) => { guide.begin(); const a = T < tDrop ? 0.15 + 0.85 * sm(T / tDrop) : 1 - sm((T - tDrop) / 0.25); if (a > 0) for (let k = 0; k <= 24; k++) {
      const p = S.clone().lerp(E, k / 24); p.y = this.gy + 0.05; _a.copy(p).addScaledVector(this.Rt, 0.12 * sz); _b.copy(p).addScaledVector(this.Rt, -0.12 * sz); guide.push(_a, _b, k / 24, a * (0.6 + 0.4 * Math.sin(T * 40 + k))); } guide.end(); });
    // the giant blade of light: a huge shallow crescent in the plane (forward, up), dropping from the sky onto the line
    const Rb = Math.max(L * 1.2, 26 * sz), half = Math.asin(Math.min(0.99, (L / 2 + 1) / Rb)), blade = {C: Mid.clone(), E1: UP.clone().multiplyScalar(-1), E2: this.F.clone(), r: Rb, th: 4.5 * sz,
      a0: -half, a1: half, t: tDrop - 0.1, sw: 0.05, hold: 0.35, out: 0.4, lift: 0};
    this.arc(blade);
    this.upd.push((T) => { const k = clamp((T - (tDrop - 0.1)) / 0.1); blade.C.copy(Mid).setY(this.gy + Rb + (1 - eOut(k)) * Hs + (T > tDrop + blade.hold ? (T - tDrop - blade.hold) * 18 : 0)); });
    this.at(tDrop, () => {
      this.shake(24);
      this.hit('drop', e => (segDist(e.centre, S, E) < 1.8 * sz + (e.r || 0.4) && e.centre.y - this.gy < 8) ? UP.clone().addScaledVector(_a.set(e.centre.x - Mid.x, 0, e.centre.z - Mid.z).normalize(), 0.25).normalize() : null, 1.6);
      this.crack({S, dir: this.F.clone(), len: L, w: 0.7 * sz, speed: 60, t: tDrop, amp: 0.6 * sz, branches: 10, brLen: 1.6, key: null, slabs: 1.6, slabSize: 2.0, tilt: 0.95, geysers: 0.9, gH: 1.6, both: true, hold: 0.6,
        dig: {w: 1.25 * sz, depth: 2.2, kind: 'trench', glow: true}});
      for (const P of [S, E, Mid]) { this.burst(P, 2.4 * sz, 1.6); this.world('crater', {x: P.x, z: P.z, r: 1.6 * sz}); }
      for (let k = 0; k <= 10; k++) { const P = S.clone().lerp(E, k / 10); this.at(tDrop + 0.02 * k + 0.05 * this.R(), () => { this.geyser(P, (9 + 6 * this.R()) * sz, (0.6 + 0.4 * this.R()) * sz, 0.9, null); this.rubble(P, 4, 11, null, 0.22); }); }
      this.world('hitline', {ax: S.x, az: S.z, bx: E.x, bz: E.z, r: 2.2 * sz, mul: 2}); this.world('blast', {x: Mid.x, z: Mid.z, r: L * 0.4, mul: 1});
      this.world('slice', {x: S.x, z: S.z, fx: this.F.x, fz: this.F.z, sx: this.Rt.x, sz: this.Rt.z, r0: 0, r1: L, arc: 0.25, y: 1.2, mul: 2});
    });
    this.upd.push((T) => { if (T > tDrop && T < tDrop + 2.6 && this.R() < 0.5) this.embers(S.clone().lerp(E, this.R()).setY(this.gy + 0.2), 1, 1.5 * sz, 1.4); });
    this.endT = Math.max(this.endT, tDrop + 3.2 + this.linger);
  }
};

/* One sim tick (dt s). Returns false once the cleave is over. */
Cleave.prototype.tick = function (ctx, dt) {
  this.ctx = ctx || this.ctx; this.t += dt; this.tickN = (this.tickN || 0) + (dt > 0 ? 1 : 0);
  if (!this.started) { if (this.t * 1000 >= this.cf.cv_delay_ms) { this.aim(ctx); this.start(); } else return true; }
  const dtT = dt * this.spd; this.T = (this.t - this.t0) * this.spd; const T = this.T;
  while (this.ev.length && this.ev[0].t <= T) { const e = this.ev.shift(); try { e.fn(); } catch (err) { console.error('cleave3d event', err); } }
  for (const f of this.upd) try { f(T, dtT); } catch (err) { console.error('cleave3d update', err); }
  for (const s of this.arcs) this.drawArc(s);
  for (const cr of this.cracks) this.drawCrack(cr, dtT);
  let live = 0; for (const p of this.pools) live += p.update(dtT, this.gy);
  if (this.gashList) for (const g of this.gashList) if (g.tick(dtT)) live++;
  const gk = Math.max(0, 1 - Math.max(0, T - this.endT + 1.5) / 1.5); this.mats[0].uniforms.uGlowK.value = this.mats[1].uniforms.uGlowK.value = 0.85 * Math.min(1, this.glowK) * gk;
  return T < this.endT || live > 0 || this.ev.length > 0;
};
Cleave.prototype.newGash = function () {
  const g = new Gash({scene: this.scene, col: this.col, core: this.core, hot_s: this.cf.cv_hot_s, fade_s: this.linger + 2.5 + this.cf.cv_hot_s, scorch: 1, dust: this.debK + 0.3,
    sparks: this.glowK, dirt: this.dirt, seed: (this.seed ^ ((this.gashes = (this.gashes || 0) + 1) * 2654435761)) >>> 0});
  (this.gashList || (this.gashList = [])).push(g); return g;
};
Cleave.prototype.setVisible = function (v) { if (this.gashList) this.gashList.forEach(g => g.setVisible(v)); this.shown = v; this.pools.forEach(p => p.setVisible(v)); this.strips.forEach(s => { s.m.visible = v; }); };
Cleave.prototype.dispose = function () { if (this.gashList) this.gashList.forEach(g => g.dispose()); this.pools.forEach(p => p.dispose()); this.strips.forEach(s => s.dispose()); this.mats.forEach(m => m.dispose()); };
// for the planet / conditions: nothing (the cleave digs and cuts through planetCleave itself, so planetFx must not furrow it again)
Cleave.prototype.worldFx = function () { return []; };

// how long a cleave with these settings lives (ms), for FX Studio 3D's preview tail
function lengthMs(c) { const o = norm(c), sp = o.cv_speed_pct / 100, L = o.cv_len_m, lg = o.cv_linger_ms / 1000;
  const base = {rift: 0.1 + L / 42 + lg + 2, plough: 0.1 + L / 17 + 2.2, cross: 0.44 + 2.3 + lg, reap: 0.12 + L / 30 + 1.4, heaven: 0.62 + 3.3 + lg}[o.cv_style] || 2;
  return o.cv_delay_ms + base / sp * 1000; }

/* Starter presets (FX Studio 3D only, group "Ground cleaves 3D"): one effect each = the cleave (its 2D copy is hidden).
   The 2D host is a small static sprite on the body; damage / knockback / launch angle are its normal battle + Hit panel
   settings. */
const eff = (name, c1, st, life, fx3d, battle) => ({prim: 'sprite', name, tag: 'cleave', anchor: 'figure', offset: [0, 0], start_frame: st, end_frame: st + 1, life_ticks: life, motion: {kind: 'static'}, blend: 'normal',
  color: {mode: 'solid', c1}, params: {shape: 'orb', radius: 2, hot: true, fade: true},
  battle: Object.assign({deals_damage: true, damage: 14, pierce: true, rehit_ticks: 0, knockback: 6, blockable: true, deflectable: false, armed: 1}, battle || {}),
  fx3d: Object.assign({cv_world: true, kb_dir: 'travel', kb_elev_deg: 35}, fx3d)});
const PRESETS = [
  {name: 'Rift Cleave', group: 'Ground cleaves 3D', desc: 'An overhead cut slams down in front; a glowing fissure races forward and splits the ground open, light geysers burst out of it and slabs tilt up on both sides',
   effects: [eff('Rift Cleave', '#ff7a2a', 2, 60, {cv_style: 'rift', cv_len_m: 12, kb_elev_deg: 55}, {damage: 16, knockback: 7})]},
  {name: 'Tectonic Crescent', group: 'Ground cleaves 3D', desc: 'A crescent fin half buried in the ground ploughs forward, throwing up a bow wave of slabs that crash down behind it; a molten furrow is left',
   effects: [eff('Tectonic Crescent', '#ffb03a', 2, 70, {cv_style: 'plough', cv_len_m: 14, kb_elev_deg: 40}, {damage: 12, knockback: 8, rehit_ticks: 0})]},
  {name: 'Shatter Cross', group: 'Ground cleaves 3D', desc: 'An X cross-slash on the target, then the X slams into the ground: a cross-shaped crater, radial cracks, a ring of slabs heaving up and a rolling dust ring',
   effects: [eff('Shatter Cross', '#c46bff', 2, 60, {cv_style: 'cross', cv_from: 'auto', kb_elev_deg: 65}, {damage: 10, knockback: 6})]},
  {name: 'Horizon Reap', group: 'Ground cleaves 3D', desc: 'A wide flat sweep round the caster; its pressure wave runs out in an arc and cuts pillars, trees and crystals clean through on a slant',
   effects: [eff('Horizon Reap', '#5fe0ff', 2, 60, {cv_style: 'reap', cv_len_m: 16, cv_arc_deg: 200, kb_elev_deg: 20}, {damage: 12, knockback: 9})]},
  {name: 'Heaven Splitter', group: 'Ground cleaves 3D', desc: 'Finisher: light gathers in the sky over the cut line, a giant blade of light drops along it and cleaves a canyon; a wall of light, huge slabs, debris thrown high',
   effects: [eff('Heaven Splitter', '#ffe27a', 2, 90, {cv_style: 'heaven', cv_len_m: 18, cv_shake: 14, kb_elev_deg: 70}, {damage: 30, knockback: 12})]}
];

G.CLEAVE3D = {DEF, RANGE, ENUM, STYLES, STYLE_NAMES, COLORS, ROCKS, AIMS, FROMS, PRESETS, CUTS, norm, isCleave, lengthMs, Cleave, Gash};
})(window);

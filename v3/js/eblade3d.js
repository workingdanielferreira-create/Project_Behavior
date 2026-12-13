'use strict';
/* Ethereal blades in 3D (Daniel 2026-11-29: "an energy sword of light, wielded magically; hundreds of them spawned
   through portals and controlled magically"). Shared by the V3 game and FX Studio 3D through fx3d.js.
   An FX Studio blade effect (prim sprite, shape blade) with fx3d.eb_swarm on becomes ONE 3D swarm instead of the 2D
   blade on a card: its own 3D choreography (Daniel's pick: "new 3D choreography"), mix-and-match (his pick):
     - eb_blade   the blade shape: lance / katana / great / feather / star
     - eb_portal  how the portals look: runes / rift / ripple / mandala / star / none
     - eb_form    the formation, which also places the portals: halo (rings behind the caster), storm (orbits round
                  the caster), canopy (hanging under a gate over the target), wings (two wings on the caster's back),
                  cage (a sphere round the target)
     - eb_strike  how they attack: volley (straight, in order), drill (spiral in round the target, then dive), rain
                  (fall onto the ground round the target), helix (spiralling streams), converge (all slam in at once,
                  hold, then burst out)
     - eb_end     after a hit: auto (by strike) / break / pierce / plant
     - eb_hop     Blade hop beacons (bladehop3d.js): planted blades can be thrown by a Blade hop chain, striking ones landed on
   Timeline (ms settings): blades pour out of the portals tip-first over eb_spawn_ms, take formation, hold eb_hold_ms,
   strike over eb_strike_ms, stay eb_after_ms (planted ones), fade. Seeded chaos per blade (eb_chaos_pct) so no two
   passes look alike.
   Hits (Daniel's pick "3D blade hits"): only striking blades hit, each one with its own 3D segment (hilt to tip) against
   every enemy body it touches. Damage / knockback = the effect's battle settings; rehit_ticks > 0 = the swarm hits one
   enemy at most that often, else each blade hits each enemy once. A defended contact (dodge, parry, blink) does not
   use the blade up. The 2D instance it came from is neither drawn nor hit-tested (fx3d.js skips it).
   Look = V3's cel look: flat bands by facing, white-hot core (fx3d toon_*), inverted-hull ink, the planet bend.
   Units: metres, y up. */
(function (G) {
const THREE = G.THREE, TAU = Math.PI * 2;
const BLADES = ['lance', 'katana', 'great', 'feather', 'star'];
const PORTALS = ['runes', 'rift', 'ripple', 'mandala', 'star', 'none'];
const FORMS = ['halo', 'storm', 'canopy', 'wings', 'cage'];
const STRIKES = ['volley', 'drill', 'rain', 'helix', 'converge'];
const ENDS = ['auto', 'break', 'pierce', 'plant'];
const HUES = ['own', 'prism'];
const MAX = 400;
const DEF = {eb_swarm: false, eb_blade: 'lance', eb_portal: 'runes', eb_form: 'halo', eb_strike: 'volley', eb_end: 'auto', eb_count: 160,
  eb_size_pct: 100, eb_spawn_ms: 1600, eb_hold_ms: 900, eb_strike_ms: 1200, eb_after_ms: 1200, eb_chaos_pct: 100, eb_spin_pct: 100,
  eb_reach_pct: 100, eb_portal_pct: 100, eb_hue: 'own', eb_hue_spread: 120, eb_invert: false, eb_threads: false, eb_streaks: true, eb_hop: false,
  // Blade burst (finisher, Daniel 2026-11-29): a blade of this effect reaching its destination explodes there and blasts the
  // caster's hop blades within eb_burst_r_m outward (bladehop3d.js / fx3d.js Runner.hopBurst); also on 2D blade effects
  eb_burst: 'off', eb_burst_r_m: 10, eb_burst_speed: 28, eb_burst_lift_pct: 45, eb_burst_after: 'replant', eb_burst_stay_ms: 8000,
  eb_burst_damage: 6, eb_burst_kb: 8, eb_burst_shake: 10};
const RANGE = {eb_burst_r_m: [0.5, 80], eb_burst_speed: [1, 200], eb_burst_lift_pct: [0, 200], eb_burst_stay_ms: [0, 60000], eb_burst_damage: [0, 100000], eb_burst_kb: [0, 1000], eb_burst_shake: [0, 60],
  eb_count: [1, MAX], eb_size_pct: [10, 400], eb_spawn_ms: [0, 10000], eb_hold_ms: [0, 20000], eb_strike_ms: [0, 10000],
  eb_after_ms: [0, 20000], eb_chaos_pct: [0, 300], eb_spin_pct: [0, 500], eb_reach_pct: [20, 400], eb_portal_pct: [0, 400], eb_hue_spread: [0, 360]};
const BURSTS = ['off', 'first', 'every', 'last'], BURST_AFTER = ['replant', 'fade'];
const ENUM = {eb_burst: BURSTS, eb_burst_after: BURST_AFTER, eb_blade: BLADES, eb_portal: PORTALS, eb_form: FORMS, eb_strike: STRIKES, eb_end: ENDS, eb_hue: HUES};
function num(v, d) { v = +v; return isFinite(v) ? v : d; }
function norm(c) {
  const o = {}; c = c || {};
  for (const k in DEF) {
    let v = c[k] === undefined ? DEF[k] : c[k];
    if (typeof DEF[k] === 'number') { v = num(v, DEF[k]); if (RANGE[k]) v = Math.max(RANGE[k][0], Math.min(RANGE[k][1], v)); }
    else if (typeof DEF[k] === 'boolean') v = !!v;
    else if (ENUM[k] && ENUM[k].indexOf(v) < 0) v = DEF[k];
    o[k] = v;
  }
  o.eb_count = Math.round(o.eb_count); return o;
}
// is this effect (fx) with its fx3d cfg (c) a 3D swarm?
function isSwarm(fx, c) { return !!(fx && fx.prim === 'sprite' && fx.params && fx.params.shape === 'blade' && c && c.eb_swarm && c.render !== 'card'); }

const clamp = (x, a, b) => Math.max(a == null ? 0 : a, Math.min(b == null ? 1 : b, x));
const sm = x => { x = clamp(x); return x * x * (3 - 2 * x); };
const lerp = (a, b, t) => a + (b - a) * t;
function rng(seed) { let s = (seed >>> 0) || 1; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/* ---------------------------------------------------------------- blade meshes: lofted diamond sections, faceted */
const S_ = (c, a, b) => ({c, a, b}), Z = [0, 0, 0];
function loft(parts, top, bot) {
  const P = [];
  const add = (a, b, c, o) => {
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]];
    const m = [(a[0] + b[0] + c[0]) / 3 - o[0], (a[1] + b[1] + c[1]) / 3 - o[1], (a[2] + b[2] + c[2]) / 3 - o[2]];
    if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0) P.push(...a, ...c, ...b); else P.push(...a, ...b, ...c);
  };
  for (const st of parts) {
    const rings = st.map(s => [0, 1, 2, 3].map(j => { const g = j < 2 ? 1 : -1, v = j % 2 ? s.b : s.a; return [s.c[0] + g * v[0], s.c[1] + g * v[1], s.c[2] + g * v[2]]; }));
    for (let k = 0; k < st.length - 1; k++) {
      const o = [(st[k].c[0] + st[k + 1].c[0]) / 2, (st[k].c[1] + st[k + 1].c[1]) / 2, (st[k].c[2] + st[k + 1].c[2]) / 2];
      for (let j = 0; j < 4; j++) { const j2 = (j + 1) % 4; add(rings[k][j], rings[k + 1][j], rings[k + 1][j2], o); add(rings[k][j], rings[k + 1][j2], rings[k][j2], o); }
    }
    const f = rings[0], l = rings[rings.length - 1];
    add(f[0], f[1], f[2], st[1].c); add(f[0], f[2], f[3], st[1].c);
    add(l[0], l[1], l[2], st[st.length - 2].c); add(l[0], l[2], l[3], st[st.length - 2].c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.computeVertexNormals(); smoothN(g); g.userData = {top, bot}; return g;
}
// averaged normals for the ink hull (the faceted normals would split it at every edge)
function smoothN(g) {
  const p = g.attributes.position.array, n = g.attributes.normal.array, map = new Map(), out = new Float32Array(p.length);
  const key = i => Math.round(p[i] * 1e4) + ',' + Math.round(p[i + 1] * 1e4) + ',' + Math.round(p[i + 2] * 1e4);
  for (let i = 0; i < p.length; i += 3) { const k = key(i), s = map.get(k) || [0, 0, 0]; s[0] += n[i]; s[1] += n[i + 1]; s[2] += n[i + 2]; map.set(k, s); }
  for (let i = 0; i < p.length; i += 3) { const s = map.get(key(i)), L = Math.hypot(s[0], s[1], s[2]) || 1; out[i] = s[0] / L; out[i + 1] = s[1] / L; out[i + 2] = s[2] / L; }
  g.setAttribute('aSmooth', new THREE.BufferAttribute(out, 3));
}
const grip = (bot, w) => [S_([0, -bot, 0], Z, Z), S_([0, -bot + 0.05, 0], [w * 1.7, 0, 0], [0, 0, w * 1.7]), S_([0, -bot + 0.1, 0], [w, 0, 0], [0, 0, w]), S_([0, 0, 0], [w * 1.1, 0, 0], [0, 0, w * 1.1])];
function guardX(half, h, bend) { const st = []; for (let k = 0; k <= 8; k++) { const x = -half + 2 * half * k / 8, q = Math.abs(x) / half, hh = h * (1 - 0.85 * q) + 0.002; st.push(S_([x, bend * q * q, 0], [0, hh, 0], [0, 0, hh * 0.8])); } return st; }
// each blade: hilt / guard at y 0, tip up +y (top = tip height, bot = pommel depth), metres
const SHAPES = {
  lance() { const b = []; for (let k = 0; k <= 10; k++) { const u = k / 10, w = 0.045 * (1 - u ** 3) + 0.006; b.push(S_([0, u * 1.55, 0], [w, 0, 0], [0, 0, w * 0.32])); } b.push(S_([0, 1.8, 0], Z, Z));
    return loft([b, guardX(0.22, 0.024, 0.1), grip(0.3, 0.015)], 1.8, 0.3); },
  katana() { const b = []; for (let k = 0; k <= 12; k++) { const u = k / 12; b.push(S_([0.07 * u * u, u * 1.05, 0], [0.03 - 0.008 * u, 0, 0], [0, 0, 0.016 * (1 - 0.3 * u)])); } b.push(S_([0.09, 1.14, 0], Z, Z));
    const ts = [S_([0, -0.02, 0], [0.035, 0, 0], [0, 0, 0.035]), S_([0, -0.004, 0], [0.06, 0, 0], [0, 0, 0.05]), S_([0, 0.012, 0], [0.03, 0, 0], [0, 0, 0.03])];
    return loft([b, ts, grip(0.34, 0.015)], 1.14, 0.34); },
  great() { const b = []; for (let k = 0; k <= 12; k++) { const u = k / 12; b.push(S_([0, u * 2.3, 0], [0.15 - 0.045 * u, 0, 0], [0, 0, 0.04])); } b.push(S_([0, 2.62, 0], Z, Z));
    return loft([b, guardX(0.42, 0.05, -0.05), grip(0.62, 0.027)], 2.62, 0.62); },
  feather() { const b = []; for (let k = 0; k <= 14; k++) { const u = k / 14, w = 0.012 + 0.1 * Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.02 + 0.02)), 0.7); b.push(S_([0.17 * u * u, u * 1.25, 0], [w, 0, 0], [0, 0, 0.012])); } b.push(S_([0.21, 1.32, 0], Z, Z));
    return loft([b, grip(0.22, 0.011)], 1.32, 0.22); },
  star() { const b = []; for (let k = 0; k <= 12; k++) { const u = k / 12, w = 0.028 + 0.055 * Math.sin(Math.PI * u * 0.85); b.push(S_([0, u * 1.3, 0], [w, 0, 0], [0, 0, 0.014])); } b.push(S_([0, 1.44, 0], Z, Z));
    const gz = []; for (let k = 0; k <= 6; k++) { const z = -0.17 + 0.34 * k / 6, q = Math.abs(z) / 0.17, h = 0.03 * (1 - q) + 0.001; gz.push(S_([0, 0, z], [h, 0, 0], [0, h, 0])); }
    return loft([b, guardX(0.17, 0.03, 0), gz, grip(0.24, 0.013)], 1.44, 0.24); }
};
const GEO = {};
const bladeGeo = k => GEO[k] || (GEO[k] = SHAPES[k]());
let STREAK = null;
function streakGeo() {
  if (STREAK) return STREAK;
  const g = new THREE.CylinderGeometry(1, 0, 1, 6, 1, true); g.translate(0, -0.5, 0);
  g.setAttribute('aSmooth', g.attributes.normal.clone()); return (STREAK = g);
}

/* ---------------------------------------------------------------- shaders (instanced cel look + the planet bend) */
const BEND_GLSL = [
  'uniform vec4 uBend;',
  'vec3 bendP( vec3 p ) {',
  '  if ( uBend.w <= 0.0 ) return p;',
  '  vec2 d = p.xz - uBend.xz; float r = length( d ); if ( r < 1e-5 ) return p;',
  '  float th = r / uBend.w, rr = uBend.w + p.y; vec2 dir = d / r;',
  '  return vec3( uBend.x + dir.x * sin( th ) * rr, cos( th ) * rr - uBend.w, uBend.z + dir.y * sin( th ) * rr );',
  '}'].join('\n');
const VS = [
  'uniform float uInk; uniform float uInflate;',
  BEND_GLSL,
  'attribute vec3 aSmooth;',
  '#ifdef CLIP',
  'attribute vec4 aClip;',
  '#endif',
  'varying float vF; varying vec3 vCol; varying float vClip; varying float vD;',
  'void main() {',
  '  mat4 im = modelMatrix * instanceMatrix;',
  '  vec4 wp = im * vec4( position, 1.0 );',
  '  vec3 wn = normalize( mat3( im ) * normal + vec3( 1e-6 ) );',
  '  if ( uInk > 0.5 ) wp.xyz += normalize( mat3( im ) * aSmooth + vec3( 1e-6 ) ) * uInflate;',
  '#ifdef CLIP',
  '  vClip = dot( wp.xyz, aClip.xyz ) - aClip.w;',
  '#else',
  '  vClip = 1.0;',
  '#endif',
  '  vec3 bp = bendP( wp.xyz ), bn = normalize( bendP( wp.xyz + wn * 0.05 ) - bp );',
  '  vec4 mv = viewMatrix * vec4( bp, 1.0 );',
  '  vF = abs( dot( bn, normalize( cameraPosition - bp ) ) ); vD = -mv.z;',
  '#ifdef USE_INSTANCING_COLOR',
  '  vCol = instanceColor;',
  '#else',
  '  vCol = vec3( 1.0 );',
  '#endif',
  '  gl_Position = projectionMatrix * mv;',
  '}'].join('\n');
const FS = [
  'uniform vec3 uCol; uniform vec3 uShade; uniform vec3 uCore; uniform vec3 uInkCol; uniform float uBands; uniform float uCoreT; uniform float uInk; uniform float uAlpha;',
  'varying float vF; varying vec3 vCol; varying float vClip; varying float vD;',
  'void main() {',
  '  if ( vClip < 0.0 ) discard;',
  '  float nf = smoothstep( 0.35, 1.8, vD );',   // fades near the camera like every 3D FX
  '  if ( nf <= 0.0 ) discard;',
  '  if ( uInk > 0.5 ) { gl_FragColor = vec4( uInkCol, uAlpha * nf ); return; }',
  '  vec3 c;',
  '  if ( uCoreT > 0.0 && vF >= 1.0 - uCoreT ) c = uCore;',
  '  else { float k = vF / max( 0.001, 1.0 - uCoreT ); float i = min( uBands - 1.0, floor( k * uBands ) );',
  '    c = mix( uShade, uCol, uBands > 1.0 ? i / ( uBands - 1.0 ) : 1.0 ) * vCol; }',
  '  gl_FragColor = vec4( c, uAlpha * nf );',
  '}'].join('\n');
const FLAT = {x: 0, y: 0, z: 0, w: 0};
const bendRef = () => (G.World3D && G.World3D.BEND) || FLAT;
function celMat(ink, clip, alpha) {
  return new THREE.ShaderMaterial({vertexShader: VS, fragmentShader: FS, defines: clip ? {CLIP: 1} : {},
    uniforms: {uCol: {value: new THREE.Color()}, uShade: {value: new THREE.Color()}, uCore: {value: new THREE.Color()}, uInkCol: {value: new THREE.Color(0.02, 0.027, 0.05)},
      uBands: {value: 3}, uCoreT: {value: 0.3}, uInk: {value: ink ? 1 : 0}, uInflate: {value: 0.012}, uAlpha: {value: alpha}, uBend: {value: bendRef()}},
    side: ink ? THREE.BackSide : THREE.FrontSide, transparent: true, depthWrite: alpha >= 0.99});
}
// portals: one flat disc, five looks (uMode), additive
const PVS = ['varying vec2 vP;', BEND_GLSL, 'void main() { vP = uv * 2.0 - 1.0; vec4 wp = modelMatrix * vec4( position, 1.0 ); gl_Position = projectionMatrix * viewMatrix * vec4( bendP( wp.xyz ), 1.0 ); }'].join('\n');
const PFS = [
  'uniform float uOpen; uniform float uTime; uniform float uMode; uniform vec3 uA; uniform vec3 uB; varying vec2 vP;',
  'float h1( float n ) { return fract( sin( n ) * 43758.5453 ); }',
  'void main() {',
  '  vec2 p = vP / max( uOpen, 0.02 ); float r = length( p ), an = atan( p.y, p.x ), t = uTime, v = 0.0, w = 0.0;',
  '  if ( uMode < 0.5 ) {',
  '    float hexd = 0.866 / cos( mod( an + t * 0.5, 1.0472 ) - 0.5236 ); float sg = floor( an * 3.8197 - t * 0.6 );',
  '    float runes = step( 0.45, fract( an * 3.8197 - t * 0.6 ) ) * step( 0.35, h1( sg * 7.1 ) ) * smoothstep( 0.05, 0.0, abs( r - 0.82 ) );',
  '    v = smoothstep( 0.05, 0.0, abs( r - 0.95 ) ) + 0.8 * smoothstep( 0.025, 0.0, abs( r - 0.7 ) ) + 0.9 * smoothstep( 0.03, 0.0, abs( r - 0.6 * hexd ) ) + runes;',
  '    w = 0.35 * smoothstep( 0.95, 0.0, r );',
  '  } else if ( uMode < 1.5 ) {',
  '    float j = 0.07 * sin( p.y * 23.0 + t * 3.0 ) + 0.05 * sin( p.y * 47.0 - t * 5.0 ) + 0.03 * sin( p.y * 91.0 + t * 9.0 );',
  '    float wd = 0.2 * ( 1.0 - p.y * p.y ) * ( 0.75 + 0.25 * sin( p.y * 13.0 + t * 2.0 ) ); float d = abs( p.x - j ) - wd;',
  '    v = smoothstep( 0.06, 0.0, abs( d ) ) * step( abs( p.y ), 1.0 ) * 1.4;',
  '    w = step( d, 0.0 ) * step( abs( p.y ), 1.0 ) * ( 0.35 + 0.4 * step( 0.985, h1( floor( p.y * 40.0 ) + floor( t * 8.0 ) ) ) ); r = abs( p.y );',
  '  } else if ( uMode < 2.5 ) {',
  '    v = pow( 0.5 + 0.5 * sin( r * 30.0 - t * 5.0 ), 6.0 ) * smoothstep( 1.0, 0.5, r ) * 0.8 + smoothstep( 0.05, 0.0, abs( r - 0.97 ) ) * 1.2;',
  '    w = 0.3 * smoothstep( 1.0, 0.0, r );',
  '  } else if ( uMode < 3.5 ) {',
  '    float rr = 0.55 + 0.12 * cos( an * 12.0 ), tri = 0.35 * ( 1.0 + 0.18 * cos( 3.0 * ( an - t * 0.8 ) ) );',
  '    v = smoothstep( 0.03, 0.0, abs( r - rr ) ) + step( 0.5, fract( an * 5.73 + t * 0.3 ) ) * smoothstep( 0.04, 0.0, abs( r - 0.92 ) ) + smoothstep( 0.03, 0.0, abs( r - tri ) ) + pow( max( 0.0, cos( an * 16.0 + t ) ), 40.0 ) * smoothstep( 1.0, 0.3, r ) * 0.7;',
  '    w = 0.5 * smoothstep( 0.5, 0.0, r );',
  '  } else {',
  '    float c = cos( t * 0.4 ), s = sin( t * 0.4 ); vec2 q = mat2( c, -s, s, c ) * p;',
  '    v = exp( -abs( q.y ) * 34.0 ) * exp( -abs( q.x ) * 2.6 ) + exp( -abs( q.x ) * 34.0 ) * exp( -abs( q.y ) * 2.6 ) + 0.5 * smoothstep( 0.03, 0.0, abs( r - 0.5 ) );',
  '    w = smoothstep( 0.3, 0.0, r ) * 1.2;',
  '  }',
  '  gl_FragColor = vec4( ( uA * v + uB * w ) * smoothstep( 1.05, 0.9, r ) * clamp( uOpen * 1.5, 0.0, 1.0 ), 1.0 );',
  '}'].join('\n');
const PLANE = new THREE.PlaneGeometry(2, 2), RING = new THREE.RingGeometry(0.78, 1, 40);

/* ---------------------------------------------------------------- formations
   Local frame: x = sideways, y = height over the ground, z = forward (caster -> target). Caster-anchored formations use
   the caster's feet, target-anchored ones the target's feet. slot() = the blade's hilt + tip direction (world) at t s;
   order() = 0..1 when it strikes inside the strike window; portals() = where the portals open (world, fixed). */
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3(), _q = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0), YA = new THREE.Vector3(0, 1, 0);
const FORM = {
  halo: {
    portals(w) { const out = [], k = w.reach; for (let j = 0; j < 10; j++) { const a = Math.PI * (-0.12 + 1.24 * j / 9);
      out.push({c: w.loc(new THREE.Vector3(), w.Cg, Math.cos(a) * 3.4 * k, 0.9 + 3.3 * k + Math.sin(a) * 2.5 * k, -2.8), n: w.dir(new THREE.Vector3(), 0, 0.12, 1).normalize(), r: 0.62}); }
      return out; },
    pick: i => ({pi: i % 10, fr: 0.55}),
    order(w, i) { return (Math.floor(i / 3) / Math.ceil(w.N / 3) + (i % 3) * 0.17) % 1; },
    slot(w, i, t, p, d) { const r = w.R[i], k = i % 3, ch = w.chaos, sp = w.spin;
      const th = Math.floor(i / 3) / Math.ceil(w.N / 3) * TAU + r[0] * 0.15 + [0.22, -0.15, 0.09][k] * t * sp + 0.05 * ch * Math.sin(t * 1.3 + r[1] * 6);
      const rad = [2.0, 3.1, 4.3][k] * w.reach * (1 + 0.035 * ch * Math.sin(t * 1.7 + i)) + (r[2] - 0.5) * 0.4 * ch;
      w.loc(p, w.Cg, Math.cos(th) * rad, 0.9 + 3.3 * w.reach + Math.sin(th) * rad * 0.74, -2.6 + (r[3] - 0.5) * 0.6 * ch - Math.sin(th) * 0.5);
      d.copy(w.Tc).addScaledVector(w.Rt, (r[4] - 0.5) * 1.6 * ch).add(_e.set(0, 0.4 + (r[5] - 0.5) * 1.2 * ch, 0)).sub(p).normalize();
      d.addScaledVector(w.Rt, 0.05 * ch * Math.sin(t * 3.1 + r[6] * 9)); d.y += 0.05 * ch * Math.sin(t * 2.7 + r[7] * 9); d.normalize(); }
  },
  storm: {
    portals(w) { const out = [], R = rng(w.seed + 11), k = w.reach; for (let j = 0; j < 9; j++) { const a = j / 9 * TAU + R() * 0.5, rr = (3.4 + R() * 0.9) * k;
      out.push({c: w.loc(new THREE.Vector3(), w.Cg, Math.cos(a) * rr, 1.3 + R() * 3 * k, Math.sin(a) * rr), n: w.dir(new THREE.Vector3(), -Math.sin(a), 0, Math.cos(a)).normalize(), r: 0.9, sx: 0.8}); }
      return out; },
    pick: i => ({pi: i % 9, fr: 0.5}),
    order(w, i) { return w.R[i][7]; },
    slot(w, i, t, p, d) { const r = w.R[i], ch = w.chaos, q = w.tilt[i];
      const rho0 = (1.3 + 3.1 * Math.pow(r[0], 0.8)) * w.reach, h = -0.9 + 3.6 * r[1] * w.reach;
      const sg = r[3] < 0.12 ? -1 : 1, om = sg * (1.0 + 1.8 * (1 - rho0 / (4.4 * w.reach))) * w.spin;
      const ph = r[4] * TAU + om * (t + 0.45 * ch * Math.sin(0.9 * t + r[5] * 6)), cs = Math.cos(ph), sn = Math.sin(ph);
      _a.set(cs * rho0, h, sn * rho0).applyQuaternion(q); w.loc(p, w.Cg, _a.x, _a.y + 1.9, _a.z);
      _b.set(-sn * sg, 0, cs * sg).addScaledVector(_c.set(cs, 0, sn), -0.28).normalize().applyQuaternion(q); w.dir(d, _b.x, _b.y, _b.z).normalize(); }
  },
  canopy: {
    portals(w) { const k = w.reach, out = [{c: w.loc(new THREE.Vector3(), w.Tg, 0, 11 * k, -1), n: new THREE.Vector3(0, -1, 0), r: 5.6 * k}];
      for (let j = 0; j < 6; j++) { const a = j / 6 * TAU + 0.4; out.push({c: w.loc(new THREE.Vector3(), w.Tg, Math.cos(a) * 6.8 * k, (10 + (j % 2) * 0.6) * k, -1 + Math.sin(a) * 6.8 * k), n: new THREE.Vector3(0, -1, 0), r: 1.3 * k, t0: 0.4 + j * 0.1}); }
      return out; },
    pick: (i, w) => w.R[i][0] < 0.85 ? {pi: 0, fr: 0.88} : {pi: 1 + i % 6, fr: 0.7},
    order(w, i) { const r = w.R[i]; return Math.floor(r[7] * 3) / 3 + r[8] * 0.25; },
    scale(w, i) { const r = w.R[i]; return r[3] < 0.08 ? 1.7 : 0.62 + 0.8 * r[3] * r[3]; },
    slot(w, i, t, p, d) { const r = w.R[i], ch = w.chaos, sp = w.sp[i];
      p.copy(sp).add(_a.set(0.12 * ch * Math.sin(t * 0.9 + r[5] * 6), -0.4 - 1.3 * r[4], 0.12 * ch * Math.sin(t * 0.7 + r[6] * 6)));
      d.set(0.06 * ch * Math.sin(t * 1.1 + r[7] * 6), -1, 0.06 * ch * Math.cos(t * 1.3 + r[7] * 6)).normalize(); }
  },
  wings: {
    portals(w) { return [{c: w.loc(new THREE.Vector3(), w.Cg, 0, 1.95, -0.75), n: w.dir(new THREE.Vector3(), 0, 0.12, -1).normalize(), r: 1.35}]; },
    pick: () => ({pi: 0, fr: 0.8}),
    u(w, i) { const m = Math.floor(i / 2), cols = Math.ceil(Math.ceil(w.N / 2) / 3); return clamp((Math.floor(m / 3) + 0.5 * w.R[i][0]) / cols); },
    order(w, i) { return clamp((1 - this.u(w, i)) * 0.85 + (Math.floor(i / 2) % 3) * 0.05); },
    scale(w, i) { const k = Math.floor(i / 2) % 3; return [0.55, 0.8, 1.05 + 0.25 * this.u(w, i)][k]; },
    roll(w, i) { return (i % 2 ? 0 : Math.PI) + 0.2; },
    slot(w, i, t, p, d) { const r = w.R[i], side = i % 2 ? 1 : -1, k = Math.floor(i / 2) % 3, u = this.u(w, i), sp = w.spin, ch = w.chaos, rk = w.reach;
      const fl = 0.32 * Math.sin(t * 2.0 * sp) * (0.3 + u) + 0.05 * ch * Math.sin(t * 5.3 + r[1] * 6) * u, cf = Math.cos(fl), sf = Math.sin(fl);
      const bx = u * 3.6 * rk, by = (0.9 * Math.sin(u * Math.PI * 0.85) + u * 0.7) * rk, x = bx * cf - by * sf, y = bx * sf + by * cf;
      const fx = 0.25 + 0.55 * u, fy = -1 + 0.75 * u, dx = fx * cf - fy * sf, dy = fx * sf + fy * cf;
      w.dir(d, side * dx, dy, -0.25).normalize();
      w.loc(p, w.Cg, side * (0.25 + x), 1.75 + y, -0.4 - 0.5 * u - k * 0.07).addScaledVector(d, k * 0.3); }
  },
  cage: {
    M(w, out) { return out.copy(w.Tc).add(_e.set(0, 0.8, 0)); },
    portals(w) { const out = [], R = rng(w.seed + 29), M = this.M(w, new THREE.Vector3());
      for (let j = 0; j < 16; j++) { const y = R() * 0.9 - 0.1, a = R() * TAU, rr = Math.sqrt(1 - y * y), c = M.clone().addScaledVector(_a.set(Math.cos(a) * rr, y, Math.sin(a) * rr), 6.5 * w.reach);
        c.y = Math.max(w.gy + 0.8, c.y); out.push({c, n: M.clone().sub(c).normalize(), r: 0.7, t0: 0.05 + R() * 0.6}); }
      return out; },
    pick: i => ({pi: i % 16, fr: 0.5}),
    order(w, i) { return w.R[i][0] * 0.1; },
    slot(w, i, t, p, d) { const N = w.N, y = 1 - 2 * (i + 0.5) / N, rr = Math.sqrt(Math.max(0, 1 - y * y)), ph = i * 2.399963, M = this.M(w, _d);
      p.set(Math.cos(ph) * rr, y, Math.sin(ph) * rr).applyQuaternion(_q.setFromAxisAngle(w.ax, t * 0.28 * w.spin + 0.08 * w.chaos * Math.sin(t * 0.7)));
      const R = (3.5 + 0.18 * w.chaos * Math.sin(t * 1.3 + i * 0.7)) * w.reach;
      p.set(p.x * R, p.y * R * (p.y < 0 ? 0.5 : 0.9), p.z * R).add(M); if (p.y < w.gy + 0.2) p.y = w.gy + 0.2;
      d.copy(M).sub(p).normalize(); }
  }
};
const PORTAL_MODE = {runes: 0, rift: 1, ripple: 2, mandala: 3, star: 4};
const AUTO_END = {volley: 'break', drill: 'break', rain: 'plant', helix: 'break', converge: 'burst'};

/* ---------------------------------------------------------------- one swarm
   o = {scene, runner, inst, ctx, rgb [0..255], c (fx3d cfg), S (world spawn), X (lane forward), seed} */
function Swarm(o) {
  const c = o.c, cf = norm(c);
  this.t = 0; this.o = o; this.cf = cf; this.inst = o.inst; this.fx = o.inst.fx; this.N = cf.eb_count; this.seed = (o.seed >>> 0) || 1;
  this.reach = cf.eb_reach_pct / 100; this.chaos = cf.eb_chaos_pct / 100; this.spin = cf.eb_spin_pct / 100; this.size = cf.eb_size_pct / 100;
  this.form = FORM[cf.eb_form]; this.strike = cf.eb_strike; this.end = cf.eb_end === 'auto' ? AUTO_END[this.strike] : cf.eb_end;
  if (this.strike === 'converge') this.end = 'burst';
  const R = rng(this.seed); this.R = []; for (let i = 0; i < this.N; i++) { const a = new Float32Array(10); for (let k = 0; k < 10; k++) a[k] = R(); this.R.push(a); }
  this.tilt = this.R.map(r => new THREE.Quaternion().setFromEuler(new THREE.Euler((r[2] - 0.5) * 0.8, 0, (r[6] - 0.5) * 0.5)));
  this.ax = new THREE.Vector3(0.3, 1, 0.2).normalize();
  this.Cg = new THREE.Vector3(); this.Tc = new THREE.Vector3(); this.Tg = new THREE.Vector3(); this.F = (o.X ? o.X.clone() : new THREE.Vector3(0, 0, 1)).setY(0);
  if (this.F.lengthSq() < 1e-6) this.F.set(0, 0, 1); this.F.normalize(); this.Rt = new THREE.Vector3(); this.gy = 0;
  this.frame(o.ctx);
  // timeline (s)
  this.spawnS = cf.eb_spawn_ms / 1000; this.A = this.spawnS + 0.6 + cf.eb_hold_ms / 1000; this.sw = cf.eb_strike_ms / 1000;
  this.F0 = this.A + this.sw + 1.3 + (this.end === 'plant' ? cf.eb_after_ms / 1000 : 0.2); this.done = this.F0 + 0.6;
  // portals (fixed where they open)
  const sc = o.runner.o.scene, pk = cf.eb_portal_pct / 100, col = new THREE.Color(o.rgb[0] / 255, o.rgb[1] / 255, o.rgb[2] / 255);
  this.portals = this.form.portals(this).map((p, j) => {
    const e1 = new THREE.Vector3().crossVectors(p.n, Math.abs(p.n.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : UP).normalize(), e2 = new THREE.Vector3().crossVectors(e1, p.n).normalize();
    let mesh = null;
    if (cf.eb_portal !== 'none' && pk > 0) {
      mesh = new THREE.Mesh(PLANE, new THREE.ShaderMaterial({vertexShader: PVS, fragmentShader: PFS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        uniforms: {uOpen: {value: 0.02}, uTime: {value: 0}, uMode: {value: PORTAL_MODE[cf.eb_portal]}, uA: {value: col.clone().lerp(new THREE.Color(1, 1, 1), 0.55)}, uB: {value: col.clone().multiplyScalar(0.6)}, uBend: {value: bendRef()}}}));
      mesh.position.copy(p.c); mesh.lookAt(_a.copy(p.c).add(p.n)); mesh.scale.set(p.r * pk * (p.sx || 1), p.r * pk, 1); mesh.renderOrder = 3; mesh.frustumCulled = false; mesh.visible = false; sc.add(mesh);
    }
    return Object.assign({}, p, {e1, e2, mesh, t0: p.t0 != null ? p.t0 : 0.05 + j * 0.06, rift: cf.eb_portal === 'rift'});
  });
  // spawn points: a spot inside its portal (a rift: along its crack)
  this.sp = []; this.spn = [];
  for (let i = 0; i < this.N; i++) { const r = this.R[i], pick = this.form.pick(i, this), pt = this.portals[pick.pi % this.portals.length], v = new THREE.Vector3();
    if (pt.rift) v.copy(pt.c).addScaledVector(pt.e2, (r[1] - 0.5) * 1.5 * pt.r).addScaledVector(pt.e1, (r[2] - 0.5) * 0.12 * pt.r);
    else { const rr = Math.sqrt(r[1]) * pick.fr * pt.r, an = r[2] * TAU; v.copy(pt.c).addScaledVector(pt.e1, Math.cos(an) * rr).addScaledVector(pt.e2, Math.sin(an) * rr); }
    this.sp.push(v); this.spn.push(pt.n); }
  this.scl = this.R.map((r, i) => this.size * (this.form.scale ? this.form.scale(this, i) : 1));
  // meshes
  this.geo = bladeGeo(cf.eb_blade); const top = this.geo.userData.top;
  this.top = top; this.bot = this.geo.userData.bot;
  this.clip = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); this.clip.setUsage(THREE.DynamicDrawUsage);
  this.geo2 = this.geo.clone(); this.geo2.setAttribute('aClip', this.clip);
  this.tint = new THREE.InstancedBufferAttribute(new Float32Array(this.N * 3).fill(1), 3);
  const alpha = Math.max(0.05, Math.min(1, num(c.toon_alpha_pct, 100) / 100));
  this.mat = celMat(false, true, alpha); this.inkM = celMat(true, true, alpha); this.stM = celMat(false, false, 0.45);
  this.mesh = new THREE.InstancedMesh(this.geo2, this.mat, this.N); this.ink = new THREE.InstancedMesh(this.geo2, this.inkM, this.N);
  this.mesh.instanceColor = this.tint; this.ink.instanceColor = this.tint; this.ink.instanceMatrix = this.mesh.instanceMatrix;
  this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  this.streak = new THREE.InstancedMesh(streakGeo(), this.stM, this.N); this.streak.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  [this.mesh, this.ink, this.streak].forEach((m, k) => { m.frustumCulled = false; m.renderOrder = 4 + k; sc.add(m); });
  this.look(c, o.rgb);
  // control threads, impact rings
  this.thrPos = new Float32Array(this.N * 3 * 6); const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(this.thrPos, 3));
  this.thr = new THREE.LineSegments(tg, new THREE.LineBasicMaterial({color: col.clone().lerp(new THREE.Color(1, 1, 1), 0.5), transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false}));
  this.thr.frustumCulled = false; this.thr.visible = cf.eb_threads; sc.add(this.thr);
  this.rings = []; this.ringN = 0; this.rcol = col.clone().lerp(new THREE.Color(1, 1, 1), 0.3);
  for (let k = 0; k < 28; k++) { const m = new THREE.Mesh(RING, new THREE.MeshBasicMaterial({color: this.rcol, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide}));
    m.visible = false; m.frustumCulled = false; m.userData = {age: 9, life: 0.4, size: 1}; sc.add(m); this.rings.push(m); }
  // per blade strike state
  this.st = new Uint8Array(this.N);                 // 0 waiting, 1 striking, 2 gone
  this.L = new Float32Array(this.N); this.dur = new Float32Array(this.N);
  this.P0 = this.R.map(() => new THREE.Vector3()); this.D0 = this.R.map(() => new THREE.Vector3()); this.H = this.R.map(() => new THREE.Vector3());
  this.E = this.R.map(() => new THREE.Vector3()); this.Df = this.R.map(() => new THREE.Vector3(0, -1, 0)); this.cut = new Float32Array(this.N).fill(-1); this.cutP = this.R.map(() => new THREE.Vector3()); this.cutD = this.R.map(() => new THREE.Vector3());
  this.prev = this.R.map(() => new THREE.Vector3()); this.seen = new Uint8Array(this.N); this.hitR = this.R.map(() => []); this.last = new Map();
  this.pos = this.R.map(() => new THREE.Vector3()); this.dirv = this.R.map(() => new THREE.Vector3(0, 1, 0)); this.vis = new Uint8Array(this.N); this.k = new Float32Array(this.N);
  for (let i = 0; i < this.N; i++) this.L[i] = this.strike === 'converge' ? this.A + 0.14 * this.R[i][0] ** 2 : this.A + this.sw * (this.form.order(this, i) * 0.85 + this.R[i][5] * 0.15);
  this.tick(o.ctx, 0);
}
Swarm.prototype.loc = function (out, base, x, y, z) { return out.copy(base).addScaledVector(this.Rt, x).addScaledVector(UP, y).addScaledVector(this.F, z); };
Swarm.prototype.dir = function (out, x, y, z) { return out.set(0, 0, 0).addScaledVector(this.Rt, x).addScaledVector(UP, y).addScaledVector(this.F, z); };
Swarm.prototype.frame = function (ctx) {
  if (!ctx) return;
  this.gy = num(ctx.groundY, this.gy);
  this.Cg.set(ctx.centre.x, this.gy, ctx.centre.z);
  if (ctx.target && ctx.target.centre) this.Tc.copy(ctx.target.centre);
  else if (!this._tSet) this.Tc.copy(ctx.centre).addScaledVector(this.F, 8);
  this._tSet = true; this.Tg.set(this.Tc.x, this.gy, this.Tc.z);
  _a.copy(this.Tc).sub(ctx.centre).setY(0); if (_a.lengthSq() > 0.04) this.F.lerp(_a.normalize(), this.t < 0.05 ? 1 : 0.15).normalize();
  this.Rt.crossVectors(this.F, UP).normalize();
};
Swarm.prototype.look = function (c, rgb) {
  const col = new THREE.Color(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255), sh = Math.max(0, num(c.toon_shade_pct, 55)) / 100, cf = this.cf;
  const core = new THREE.Color(typeof c.toon_core === 'string' ? c.toon_core : '#ffffff'), bands = Math.max(1, Math.min(6, Math.round(num(c.toon_bands, 3)))), coreT = clamp(num(c.toon_core_pct, 30) / 100, 0, 0.95);
  const inkM = Math.max(0, num(c.toon_ink_m, 0.02)) * 0.6;
  const set = (m, cl, shd, cr, ink) => { const u = m.uniforms; u.uCol.value.copy(cl); u.uShade.value.copy(shd); u.uCore.value.copy(cr); u.uBands.value = bands; u.uCoreT.value = coreT; u.uInflate.value = inkM; if (ink) u.uInkCol.value.copy(ink); };
  if (cf.eb_invert) {   // void blade: dark body, glowing rim, light ink line
    const rim = col.clone().lerp(new THREE.Color(1, 1, 1), 0.25), dark = col.clone().multiplyScalar(0.07);
    [this.mat, this.inkM].forEach(m => set(m, dark, rim, new THREE.Color(0.02, 0.012, 0.04), col.clone().lerp(new THREE.Color(1, 1, 1), 0.85)));
    set(this.stM, col, col.clone().multiplyScalar(0.4), new THREE.Color(1, 1, 1));
  } else if (cf.eb_hue === 'prism') {   // every blade its own hue round the effect's colour
    const w = new THREE.Color(1, 1, 1); [this.mat, this.inkM].forEach(m => set(m, w, w.clone().multiplyScalar(sh), core)); set(this.stM, col, col.clone().multiplyScalar(sh), core);
  } else { [this.mat, this.inkM].forEach(m => set(m, col, col.clone().multiplyScalar(sh), core)); set(this.stM, col, col.clone().multiplyScalar(sh), core); }
  const hsl = {}, tc = new THREE.Color(); col.getHSL(hsl);
  for (let i = 0; i < this.N; i++) {
    if (cf.eb_hue === 'prism' && !cf.eb_invert) tc.setHSL((hsl.h + (this.R[i][9] - 0.5) * cf.eb_hue_spread / 360 + 1) % 1, 0.85, 0.72);
    else tc.setScalar(0.9 + 0.1 * this.R[i][9]);
    this.tint.setXYZ(i, tc.r, tc.g, tc.b);
  }
  this.tint.needsUpdate = true;
};
Swarm.prototype.ring = function (p, n, size, life) {
  const m = this.rings[this.ringN++ % this.rings.length]; m.position.copy(p); m.lookAt(_e.copy(p).add(n)); Object.assign(m.userData, {age: 0, life: life || 0.4, size}); m.visible = true;
};
// the blade's strike path at time t (s) -> p (hilt), d (tip dir), returns k (scale 0..1) or -1 = gone
Swarm.prototype.flight = function (i, t, p, d) {
  const r = this.R[i], L = this.L[i], s = this.scl[i], top = this.top * s, P0 = this.P0[i], D0 = this.D0[i], H = this.H[i], E = this.E[i], dur = this.dur[i];
  const cutT = this.cut[i];
  if (cutT >= 0 && this.end !== 'pierce' && this.strike !== 'converge') {   // it hit a body
    const u2 = (t - cutT) / 0.12; d.copy(this.cutD[i]);
    if (this.end === 'plant') { p.copy(this.cutP[i]); return 1; }
    p.copy(this.cutP[i]).addScaledVector(d, 0.4 * u2); return u2 > 1 ? -1 : 1 - u2;
  }
  const u = (t - L) / Math.max(1e-3, dur);
  if (this.strike === 'converge') {
    const B = this.A + 0.75;
    if (t < B) { p.lerpVectors(P0, E, Math.min(1, u) ** 2); d.copy(D0); if (u >= 1) { p.x += 0.025 * Math.sin(t * 61 + i); p.y += 0.025 * Math.sin(t * 53 + i * 2); } return 1; }
    const u3 = (t - B) / 0.4; d.copy(D0).negate(); p.copy(H).addScaledVector(d, 0.1 + 8 * this.reach * Math.pow(u3, 0.7)); return u3 > 1 ? -1 : 1 - u3;
  }
  if (u < 1) {
    if (this.strike === 'volley') { p.lerpVectors(P0, E, Math.pow(u, 1.7)); d.copy(E).sub(P0).normalize(); return 1; }
    if (this.strike === 'helix') { this.helixAt(i, u, p); this.helixAt(i, Math.min(1, u + 0.02), _c); d.copy(_c).sub(p); if (d.lengthSq() < 1e-10) d.copy(H).sub(P0); d.normalize().lerp(D0, Math.max(0, 1 - u * 6)).normalize(); return 1; }
    if (this.strike === 'rain') { const v = u * u, w = 1 - v; _c.set(E.x, Math.max(P0.y, this.gy + 4 * this.reach), E.z);
      p.set(w * w * P0.x + 2 * w * v * _c.x + v * v * E.x, w * w * P0.y + 2 * w * v * _c.y + v * v * E.y, w * w * P0.z + 2 * w * v * _c.z + v * v * E.z);
      d.set(2 * w * (_c.x - P0.x) + 2 * v * (E.x - _c.x), 2 * w * (_c.y - P0.y) + 2 * v * (E.y - _c.y), 2 * w * (_c.z - P0.z) + 2 * v * (E.z - _c.z));
      if (d.lengthSq() < 1e-8) d.set(0, -1, 0); d.normalize().lerp(D0, Math.max(0, 1 - u * 4)).normalize(); return 1; }
    // drill: spiral in round the target, then a short dive
    const dd = dur - 0.15, ut = (t - L) / dd;
    if (ut < 1) { this.drillAt(i, ut, p); this.drillAt(i, Math.min(1, ut + 0.02), _c); d.copy(_c).sub(p); if (d.lengthSq() < 1e-10) d.copy(D0); d.normalize().lerp(D0, Math.max(0, 1 - ut * 5)).normalize(); return 1; }
    this.drillAt(i, 1, _c); const v = (t - L - dd) / 0.15; d.copy(this.Df[i]); p.lerpVectors(_c, E, Math.min(1, v)); return 1;
  }
  // after the planned hit point
  const u2 = t - L - dur;
  const Df = this.Df[i];
  if (this.end === 'plant') {
    if (this.strike === 'rain') { const ang = 0.1 * Math.exp(-7 * u2) * Math.sin(38 * u2); d.copy(Df); d.x += ang; d.normalize(); p.copy(H).addScaledVector(d, -(top - (0.25 + 0.3 * r[4]) * top)); return 1; }
    d.copy(Df); p.copy(E); return 1; }
  d.copy(Df);
  if (this.end === 'pierce') { const v = u2 / 0.3; p.copy(E).addScaledVector(d, 6 * this.reach * v); return v > 1 ? -1 : Math.min(1, 2 - 2 * v); }
  const v = u2 / 0.14; p.copy(E).addScaledVector(d, 1.6 * v); return v > 1 ? -1 : 1 - v;
};
Swarm.prototype.helixAt = function (i, v, out) {
  const r = this.R[i], P0 = this.P0[i], E = this.E[i], side = i % 2 ? 1 : -1;
  const Ld = _a.copy(E).sub(P0).normalize(), e1 = _b.crossVectors(Ld, UP); if (e1.lengthSq() < 1e-6) e1.set(1, 0, 0); e1.normalize(); const e2 = _d.crossVectors(e1, Ld);
  const rho = (1.2 + 0.8 * r[7]) * this.reach * Math.pow(Math.sin(Math.PI * v), 0.8), ps = r[8] * TAU + side * v * 3.5 * Math.PI * (0.6 + 0.4 * this.chaos + 0.0001);
  return out.lerpVectors(P0, E, Math.pow(v, 1.3)).addScaledVector(e1, rho * Math.cos(ps)).addScaledVector(e2, rho * Math.sin(ps));
};
Swarm.prototype.drillAt = function (i, v, out) {
  const r = this.R[i], P0 = this.P0[i], H = this.H[i], sg = r[3] < 0.12 ? -1 : 1;
  const dx = P0.x - H.x, dz = P0.z - H.z, rho0 = Math.max(1.2, Math.min(6 * this.reach, Math.hypot(dx, dz))), ps0 = Math.atan2(dz, dx);
  const rho = lerp(rho0, 0.9, sm(v)), ps = ps0 + sg * (v * 2.5 + v * v * 3) * Math.PI * this.spin;
  const y = lerp(P0.y, H.y + (r[1] - 0.5) * 1.6, sm(v));
  out.set(H.x + Math.cos(ps) * rho, y, H.z + Math.sin(ps) * rho);
  if (v < 0.2) { const k = sm(v / 0.2); out.lerpVectors(_e.copy(P0), out, k); }
  return out;
};
// lock blade i's strike: start where it is now, aim at the target as it stands now
Swarm.prototype.launch = function (i) {
  const r = this.R[i], ch = this.chaos, s = this.scl[i], top = this.top * s, P0 = this.P0[i].copy(this.pos[i]), D0 = this.D0[i].copy(this.dirv[i]), H = this.H[i], E = this.E[i];
  const Tc = this.Tc;
  if (this.strike === 'rain') {
    _a.set(P0.x - Tc.x, 0, P0.z - Tc.z).multiplyScalar(0.5); const lim = 6 * this.reach; if (_a.length() > lim) _a.setLength(lim);
    H.set(Tc.x + _a.x + (r[5] - 0.5) * 1.5 * ch, this.gy, Tc.z + _a.z + (r[6] - 0.5) * 1.5 * ch);
    const Df = _b.set((r[5] - 0.5) * 0.5, -1, (r[6] - 0.5) * 0.5).normalize(), e = (0.25 + 0.3 * r[4]) * top;
    E.copy(H).addScaledVector(Df, -(top - e)); this.Df[i].copy(Df);
    this.dur[i] = 0.32 + 0.08 * r[9] + P0.distanceTo(E) * 0.012; return;
  }
  H.copy(Tc).add(_a.set((r[4] - 0.5) * 1.4 * ch, 0.2 + (r[5] - 0.5) * 1.6 * ch, (r[6] - 0.5) * 0.8 * ch)); if (H.y < this.gy + 0.05) H.y = this.gy + 0.05;
  if (this.strike === 'converge') { H.copy(Tc); this.D0[i].copy(H).sub(P0).normalize(); this.Df[i].copy(this.D0[i]); E.copy(H).addScaledVector(this.D0[i], -(top + 0.08)); this.dur[i] = 0.22; return; }
  if (this.strike === 'drill') { H.copy(Tc).add(_a.set((r[4] - 0.5) * 0.7 * ch, (r[5] - 0.5) * 0.8, (r[6] - 0.5) * 0.7 * ch)); this.drillAt(i, 1, _c); this.Df[i].copy(H).sub(_c).normalize(); E.copy(H).addScaledVector(this.Df[i], -top); this.dur[i] = 0.9 + 0.3 * r[8] + 0.15; return; }
  _b.copy(H).sub(P0).normalize(); E.copy(H).addScaledVector(_b, -top); this.Df[i].copy(_b);
  this.dur[i] = this.strike === 'helix' ? 0.75 + 0.2 * r[3] : 0.26 + 0.12 * r[7];
};
const _m = new THREE.Matrix4(), _qq = new THREE.Quaternion(), _qr = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _v = new THREE.Vector3(), _hp = new THREE.Vector3(), _hd = new THREE.Vector3();
const HIDE = new THREE.Matrix4().compose(new THREE.Vector3(0, -9999, 0), new THREE.Quaternion(), new THREE.Vector3(1e-4, 1e-4, 1e-4));
/* One sim tick (dt s). Places every blade, runs the strike, then the hits. Returns false once the swarm is over. */
Swarm.prototype.tick = function (ctx, dt) {
  const t0 = this.t, t = (this.t += dt), cf = this.cf, N = this.N, A = this.A, top = this.top, bot = this.bot;
  this.frame(ctx);
  const fade = 1 - sm((t - this.F0) / 0.6);
  for (const p of this.portals) { if (!p.mesh) continue; const op = sm((t - p.t0) / 0.45) * (1 - sm((t - (Math.min(A, this.spawnS + 0.9) + 0.6)) / 0.5));
    p.mesh.material.uniforms.uOpen.value = Math.max(0.02, op); p.mesh.material.uniforms.uTime.value = t; p.mesh.visible = op > 0.01; }
  const spawnEnd = this.spawnS, thr = cf.eb_threads && t < A + 0.25; let ti = 0; const hand = thr ? this.handAt(ctx) : null;
  for (let i = 0; i < N; i++) {
    const r = this.R[i], s = this.scl[i], ts = spawnEnd * (0.05 + 0.95 * Math.pow(i / N, 0.8)) + r[8] * 0.15, em = 0.2 + 0.12 * r[9], sp = this.sp[i], n = this.spn[i];
    const p = this.pos[i], d = this.dirv[i]; let k = 1, roll = this.form.roll ? this.form.roll(this, i) : r[8] * 3;
    this.vis[i] = 0;
    if (t < ts || this.st[i] === 2) { this.mesh.setMatrixAt(i, HIDE); this.streak.setMatrixAt(i, HIDE); this.seen[i] = 0; continue; }
    if (t < ts + em) {   // sliding out of the portal tip-first, cut by the portal's plane
      const u = (t - ts) / em; d.copy(n); p.copy(sp).addScaledVector(n, lerp(-top, bot, u) * s);
      this.clip.setXYZW(i, n.x, n.y, n.z, n.dot(sp));
    } else {
      this.clip.setXYZW(i, 0, 1, 0, -1e6);
      if (this.st[i] === 0 && t >= this.L[i]) { this.launch(i); this.st[i] = 1; }
      if (this.st[i] === 1) {
        k = this.flight(i, t, p, d);
        if (k < 0) { this.st[i] = 2; this.mesh.setMatrixAt(i, HIDE); this.streak.setMatrixAt(i, HIDE); continue; }
        const hitT = this.L[i] + this.dur[i];
        if (t0 < hitT && hitT <= t && this.cut[i] < 0) this.arrived(i);
        if (t0 < hitT && hitT <= t && this.cut[i] < 0 && i % (this.strike === 'converge' ? 12 : 2) === 0) this.ring(this.strike === 'rain' ? _p.copy(this.H[i]).setY(this.gy + 0.03) : this.H[i], this.strike === 'rain' ? UP : d, (this.strike === 'rain' ? 1.4 : 0.85) * s);
      } else {
        this.form.slot(this, i, t, p, d);
        const b = (t - ts - em) / 0.75;
        if (b < 1) { _v.copy(sp).addScaledVector(n, bot * s + 1.4 * b * (1 - b)); p.lerpVectors(_v, p, sm(b)); d.lerpVectors(n, d, sm(b)); if (d.lengthSq() < 1e-6) d.copy(n); d.normalize(); }
        if (thr) { if (i % 2 === 0 && hand) { this.thrPos.set([hand.x, hand.y, hand.z, p.x, p.y, p.z], ti); ti += 6; }
          for (const j of [13, 21]) if (i + j < N && this.st[i + j] === 0 && this.vis[i + j] === 0 && t > spawnEnd * (0.05 + 0.95 * Math.pow((i + j) / N, 0.8)) + 0.9) {
            this.form.slot(this, i + j, t, _hp, _hd); this.thrPos.set([p.x, p.y, p.z, _hp.x, _hp.y, _hp.z], ti); ti += 6; } }
      }
    }
    k *= fade; if (k <= 0.001) { this.mesh.setMatrixAt(i, HIDE); this.streak.setMatrixAt(i, HIDE); continue; }
    this.vis[i] = 1; this.k[i] = k;
    _qq.setFromUnitVectors(YA, d); _qr.setFromAxisAngle(YA, roll); _qq.multiply(_qr);
    _m.compose(p, _qq, _s.setScalar(s * k)); this.mesh.setMatrixAt(i, _m);
    if (!this.seen[i] || dt <= 0) { this.prev[i].copy(p); this.seen[i] = 1; }
    _v.copy(p).sub(this.prev[i]); const spd = _v.length() / Math.max(dt, 1e-4); this.prev[i].copy(p);
    if (cf.eb_streaks && spd > 7 && dt > 0) { _v.normalize(); _qq.setFromUnitVectors(YA, _v); _p.copy(p).addScaledVector(d, top * s * 0.5);
      const wd = 0.08 * s; _m.compose(_p, _qq, _s.set(wd, Math.min(5, spd * 0.05), wd)); this.streak.setMatrixAt(i, _m); }
    else this.streak.setMatrixAt(i, HIDE);
  }
  if (this.strike === 'converge' && t0 < A + 0.75 && t >= A + 0.75) { const M = this.Tc;
    this.ring(M, UP, 6 * this.reach, 0.6); this.ring(M, this.Rt, 5 * this.reach, 0.55); this.ring(M, this.F, 4.5 * this.reach, 0.45); }
  this.thrPos.fill(0, ti); this.thr.geometry.attributes.position.needsUpdate = true; this.thr.material.opacity = 0.22 * fade * (1 - sm((t - A) / 0.25));
  this.mesh.instanceMatrix.needsUpdate = true; this.streak.instanceMatrix.needsUpdate = true; this.clip.needsUpdate = true;
  for (const m of this.rings) { const u = m.userData; if (u.age > u.life) { m.visible = false; continue; } u.age += dt; const q = clamp(u.age / u.life); m.scale.setScalar(u.size * (0.2 + 0.8 * (1 - (1 - q) ** 3))); m.material.opacity = 1 - q; }
  if (dt > 0) this.hits(ctx);
  return t < this.done;
};
// blade i reached its destination (H[i], its planned hit point): the Blade burst (eb_burst first / every / last)
Swarm.prototype.arrived = function (i) {
  const how = this.cf.eb_burst; if (how === 'off') return;
  this.nArr = (this.nArr || 0) + 1;
  if (how === 'first' && this.nArr > 1) return;
  if (how === 'last') { for (let j = 0; j < this.N; j++) if (j !== i && (this.st[j] === 0 || (this.st[j] === 1 && this.cut[j] < 0 && this.t < this.L[j] + this.dur[j]))) return; if (this.burstDone) return; this.burstDone = true; }
  const R = this.o.runner; if (R && R.hopBurst) R.hopBurst(this.cf, this.strike === 'rain' ? _p.copy(this.H[i]).setY(this.gy + 0.3) : this.H[i], this.o.rgb);
};
Swarm.prototype.handAt = function (ctx) {
  const R = this.o.runner, v = R && R.anchorWorld ? R.anchorWorld('haR', new THREE.Vector3()) : null;
  return v || new THREE.Vector3(ctx.centre.x, ctx.centre.y + 0.6, ctx.centre.z);
};
// striking blades against every enemy body: segment (hilt -> tip) to the body centre
Swarm.prototype.hits = function (ctx) {
  const b = this.fx.battle, en = ctx.enemies || [], R = this.o.runner;
  if (!b || !b.deals_damage || !en.length || !((b.armed == null ? 1 : +b.armed) >= 0.5)) return;
  const tick = Math.round(this.t * 1000 / ((G.FXK && G.FXK.TICK_MS) || 16)), every = +b.rehit_ticks || 0;
  for (let i = 0; i < this.N; i++) {
    if (this.st[i] !== 1 || !this.vis[i] || (this.cut[i] >= 0 && this.end !== 'pierce')) continue;
    if (this.strike === 'rain' && this.t > this.L[i] + this.dur[i] + 0.05) continue;   // planted: no longer cutting
    if (this.strike === 'converge' && this.t > this.A + 0.75) continue;
    const s = this.scl[i] * this.k[i], p = this.pos[i], d = this.dirv[i], len = this.top * s;
    for (const e of en) {
      if (this.hitR[i].indexOf(e.ref) >= 0) continue;
      const rr = (e.r || 0.4) + 0.06 * s;
      _v.copy(e.centre).sub(p); const along = clamp(_v.dot(d), 0, len); _hp.copy(p).addScaledVector(d, along);
      if (_hp.distanceToSquared(e.centre) > rr * rr) continue;
      const lh = this.last.get(e.ref); if (every > 0 && lh != null && tick - lh < every) continue;
      R.curEnemy = e; R.defended = 0; R.landed = 0; R._ebDir = d;
      const gm = this.inst.ab_g || 1, X = this.o.X || this.F;
      try { R.host.onHit(this.inst, b.damage * gm, d.x * X.x + d.z * X.z, -d.y, b.knockback * gm); } catch (err) { console.error('eblade3d hit', err); }
      R._ebDir = null; R.curEnemy = null;
      if (R.defended > 0 && !R.landed) continue;   // dodged / parried: the blade keeps going and may still land
      this.hitR[i].push(e.ref); this.last.set(e.ref, tick);
      if (this.end !== 'pierce' && this.strike !== 'converge' && this.cut[i] < 0) { this.cut[i] = this.t; this.cutP[i].copy(p); this.cutD[i].copy(d); this.ring(_hp, d, 0.8 * s); }
      break;
    }
  }
};
Swarm.prototype.dispose = function () {
  const sc = this.o.runner.o.scene;
  [this.mesh, this.ink, this.streak, this.thr].forEach(m => { if (m.parent) m.parent.remove(m); });
  this.portals.forEach(p => { if (p.mesh) { if (p.mesh.parent) p.mesh.parent.remove(p.mesh); p.mesh.material.dispose(); } });
  this.rings.forEach(m => { if (m.parent) m.parent.remove(m); m.material.dispose(); });
  [this.mat, this.inkM, this.stM, this.thr.material].forEach(m => m.dispose()); this.thr.geometry.dispose(); this.geo2.dispose();
  void sc;
};
Swarm.prototype.setVisible = function (v) {
  [this.mesh, this.ink, this.streak].forEach(m => { m.visible = v; }); this.thr.visible = v && this.cf.eb_threads;
  if (!v) { this.portals.forEach(p => { if (p.mesh) p.mesh.visible = false; }); this.rings.forEach(m => { m.visible = false; }); }
};
// for the planet / conditions: striking blades as short beams {H tip, T hilt, r}
Swarm.prototype.worldFx = function () {
  const out = [], b = this.fx.battle || {}, dmg = b.deals_damage ? Math.max(0, +b.damage || 0) : 0;
  for (let i = 0; i < this.N; i++) { if (this.st[i] !== 1 || !this.vis[i]) continue; const s = this.scl[i];
    out.push({inst: this.inst, prim: 'beam', moving: true, T: this.pos[i].clone(), H: this.pos[i].clone().addScaledVector(this.dirv[i], this.top * s), r: 0.06 * s, dmg, rEnd: 0}); }
  return out;
};

/* Blade hop beacons of a swarm (bladehop3d.js, Daniel 2026-11-29: "both kinds" of blades are hop beacons). Only with
   eb_hop on. Planted blades = field beacons (the Blade hop chain throws them, a blink lands beside them); striking blades
   = thrown beacons (a blink can land on one mid-air). Each entry: {kind, field, planted, launched, seq, at (blade middle),
   feet (where a fighter lands), shape, size, rgb, dir, consume(), arriveMode}. */
Swarm.prototype.beacons = function () {
  const out = []; if (!this.cf.eb_hop) return out;
  for (let i = 0; i < this.N; i++) {
    if (this.st[i] !== 1 || !this.vis[i]) continue;
    const cutT = this.cut[i], planted = this.end === 'plant' && (cutT >= 0 || this.t > this.L[i] + this.dur[i]);
    const s = this.scl[i], p = this.pos[i], d = this.dirv[i], mid = p.clone().addScaledVector(d, this.top * s * 0.5);
    const feet = planted ? new THREE.Vector3(mid.x, this.gy, mid.z).addScaledVector(_a.set(-d.x, 0, -d.z).normalize(), 0.45) : mid.clone().setY(Math.max(this.gy, mid.y - 0.9));
    if (planted && !isFinite(feet.x)) feet.set(mid.x + 0.45, this.gy, mid.z);
    const me = this, k = i;
    out.push({kind: 'swarm', field: planted, planted, launched: true, seq: this.L[i] + (this.seqBase || 0), at: mid, feet, hilt: p.clone(), dir: d.clone(),
      shape: this.cf.eb_blade, size: s, rgb: this.o.rgb, arriveMode: 'catch', consume() { me.st[k] = 2; me.mesh.setMatrixAt(k, HIDE); me.streak.setMatrixAt(k, HIDE); me.mesh.instanceMatrix.needsUpdate = true; }});
  }
  return out;
};

/* ---------------------------------------------------------------- a Blade hop throw (bladehop3d.js)
   One real 3D blade thrown by the Blade hop chain (Daniel 2026-11-29: "real 3D blade"): the 2D chain's flight in 3D.
   o = {runner, ctx, P (hilt, world m), shape, size, rgb, cfg (action_settings[a].hop, normalised), recall (streak to the
   hand first), hand() -> Vector3, seed, shards (only a shatter burst at P, no blade)}.
   Launch: aimed at the target's centre, turned a seeded angle up to spread_deg about a random axis, then curves back in
   (HOP_HOME_K of the angle left a tick) until it passes the target. past_px past it: hang (brakes, hangs hold_ms) / plant
   (dives 70 deg into the ground, stays hold_ms) / fly (on until its life ends). Pierce: hits every enemy once, 3D segment
   hilt -> tip. Laser trail = laser_trail points behind it. 2D px -> m by U (28 px = a 1.8 m body), speed px / tick. */
const HB_U = 1.8 / 28, HB_HOME_K = 0.35, HB_HOME_MIN = 3 * Math.PI / 180, HB_BRAKE = 0.45, HB_STOP = 0.8 * HB_U, HB_DIVE = 70 * Math.PI / 180;
const HB_RECALL_K = 1.4, HB_CATCH = 16 * HB_U, HB_RECALL_MAX = 30, HB_FLY_S = 2.4, HB_TRAIL_MAX = 60, HB_SHARDS = 14;
let HB_SEQ = 0;
const HVS = ['uniform float uInk; uniform float uInflate;', BEND_GLSL, 'attribute vec3 aSmooth;', 'varying vec3 vCol; varying float vD;',
  'void main() { vec4 wp = modelMatrix * instanceMatrix * vec4( position, 1.0 ); vec3 bp = bendP( wp.xyz ); vec4 mv = viewMatrix * vec4( bp, 1.0 ); vD = -mv.z;',
  '#ifdef USE_INSTANCING_COLOR', '  vCol = instanceColor;', '#else', '  vCol = vec3( 1.0 );', '#endif', '  gl_Position = projectionMatrix * mv; }'].join('\n');
const HFS = ['uniform vec3 uCol; varying vec3 vCol; varying float vD;', 'void main() { float nf = smoothstep( 0.35, 1.8, vD ); gl_FragColor = vec4( uCol * vCol * nf, 1.0 ); }'].join('\n');
function glowMat(col) {
  return new THREE.ShaderMaterial({vertexShader: HVS, fragmentShader: HFS, uniforms: {uCol: {value: col.clone()}, uInk: {value: 0}, uInflate: {value: 0}, uBend: {value: bendRef()}},
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending});
}
function HopBlade(o) {
  this.o = o; const cfg = o.cfg || {}; this.cfg = cfg; this.R = rng(o.seed || 1); this.t = 0; this.n = 0;
  this.shape = BLADES.indexOf(o.shape) >= 0 ? o.shape : 'lance'; this.geo = bladeGeo(this.shape); this.top = this.geo.userData.top;
  this.s = Math.max(0.2, num(o.size, 1)); this.p = o.P.clone(); this.v = new THREE.Vector3(); this.d = (o.dir ? o.dir.clone() : new THREE.Vector3(0, 1, 0)).normalize();
  this.spd = Math.max(0.05, num(cfg.speed, 26)) * HB_U * 1000 / ((G.FXK && G.FXK.TICK_MS) || 16);   // m/s
  this.phase = o.shards ? 'shards' : o.scatter ? 'scatter' : o.recall ? 'recall' : 'launch'; this.launched = false; this.passed = false; this.stopped = false; this.planted = false;
  this.hold = Math.max(0, num(cfg.hold_ms, 1500)) / 1000; this.endT = null; this.hitR = []; this.used = false; this.seq = 0;
  this.T0 = new THREE.Vector3(); this.dl = new THREE.Vector3(1, 0, 0); this.gy = 0; this.trail = []; this.trailN = Math.max(0, Math.min(HB_TRAIL_MAX, Math.round(num(cfg.laser_trail, 14))));
  const col = new THREE.Color(o.rgb[0] / 255, o.rgb[1] / 255, o.rgb[2] / 255); this.col = col;
  const sc = o.runner.o.scene;
  this.mat = celMat(false, false, 1); this.inkM = celMat(true, false, 1);
  [this.mat, this.inkM].forEach(m => { const u = m.uniforms; u.uCol.value.copy(col); u.uShade.value.copy(col).multiplyScalar(0.55); u.uCore.value.set(1, 1, 1); u.uBands.value = 3; u.uCoreT.value = 0.32; u.uInflate.value = 0.012; });
  this.mesh = new THREE.InstancedMesh(this.geo, this.mat, 1); this.ink = new THREE.InstancedMesh(this.geo, this.inkM, 1); this.ink.instanceMatrix = this.mesh.instanceMatrix;
  this.trM = glowMat(col.clone().lerp(new THREE.Color(1, 1, 1), 0.35));
  this.tr = new THREE.InstancedMesh(streakGeo(), this.trM, HB_TRAIL_MAX); this.tr.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(HB_TRAIL_MAX * 3), 3);
  this.tr.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  this.sh = new THREE.InstancedMesh(this.geo, this.mat, HB_SHARDS); this.shP = []; this.shV = []; this.shQ = []; this.shT = -1;
  for (let k = 0; k < HB_SHARDS; k++) { this.sh.setMatrixAt(k, HIDE); this.shP.push(new THREE.Vector3()); this.shV.push(new THREE.Vector3()); this.shQ.push(new THREE.Quaternion()); }
  for (let k = 0; k < HB_TRAIL_MAX; k++) this.tr.setMatrixAt(k, HIDE);
  this.rings = []; this.ringN = 0;
  for (let k = 0; k < 6; k++) { const m = new THREE.Mesh(RING, new THREE.MeshBasicMaterial({color: col.clone().lerp(new THREE.Color(1, 1, 1), 0.4), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide}));
    m.visible = false; m.frustumCulled = false; m.userData = {age: 9, life: 0.3, size: 1}; sc.add(m); this.rings.push(m); }
  [this.mesh, this.ink, this.tr, this.sh].forEach((m, k) => { m.frustumCulled = false; m.renderOrder = 4 + k; sc.add(m); });
  this.mesh.visible = this.ink.visible = !o.shards;
  // the effect it hits as (fxlive.js fxHit reads fx.tag / motion / battle); kb along its flight
  this.inst = {fx: {prim: 'sprite', name: 'Hop throw', tag: 'blade', motion: {kind: 'travel'}, params: {shape: 'blade', radius: 2},
    battle: {deals_damage: num(cfg.damage, 0) > 0, damage: num(cfg.damage, 0), knockback: num(cfg.knockback, 0), pierce: true, rehit_ticks: 0, armed: 1}}, ab_g: 1};
  if (G.FX3D && G.FX3D.cfg3d) { this.inst._c = Object.assign({}, G.FX3D.cfg3d(this.inst.fx), {kb_dir: 'travel'}); }
  if (o.shards) this.shatter(this.p, this.d, o.blastR);
  if (o.scatter) {   // blown out of a Blade burst: o.scatter = {v (m/s), after replant / fade, stay (s)}
    this.v.copy(o.scatter.v); this.launched = true; this.seq = ++HB_SEQ; this.flyT = 0; this.after = o.scatter.after || 'replant'; this.hold = Math.max(0, num(o.scatter.stay, 8));
    this.spinAx = new THREE.Vector3(this.R() - 0.5, this.R() - 0.5, this.R() - 0.5).normalize(); this.spinW = (8 + 14 * this.R()) * (this.R() < 0.5 ? -1 : 1);
  }
  this.frame(o.ctx);
  if (this.phase === 'launch') this.launch(o.ctx);
  this.pose();
}
HopBlade.prototype.frame = function (ctx) { if (ctx) this.gy = num(ctx.groundY, this.gy); };
HopBlade.prototype.tgt = function (ctx, out) {
  if (ctx && ctx.target && ctx.target.centre) return out.copy(ctx.target.centre);
  return out.copy(this.p).addScaledVector(this.dl, 6);
};
HopBlade.prototype.ring = function (p, n, size, life) {
  const m = this.rings[this.ringN++ % this.rings.length]; m.position.copy(p); m.lookAt(_e.copy(p).add(n)); Object.assign(m.userData, {age: 0, life: life || 0.3, size}); m.visible = true;
};
HopBlade.prototype.aim = function (T, spd) { const d = _a.copy(T).sub(this.p); if (d.lengthSq() < 1e-8) d.set(1, 0, 0); d.normalize(); this.v.copy(d).multiplyScalar(spd); this.d.copy(d); };
HopBlade.prototype.launch = function (ctx) {
  const T = this.tgt(ctx, _b); this.aim(T, this.spd);
  const sp = num(this.cfg.spread_deg, 0) * Math.PI / 180;
  if (sp > 0) {   // a seeded turn up to spread about a random axis square to the aim
    const ax = _c.crossVectors(this.d, Math.abs(this.d.y) > 0.95 ? _d.set(1, 0, 0) : UP).normalize().applyAxisAngle(this.d, this.R() * TAU);
    const a = (this.R() * 2 - 1) * sp; this.v.applyAxisAngle(ax, a); this.d.copy(this.v).normalize();
  }
  this.T0.copy(T); this.dl.copy(this.d); this.launched = true; this.phase = 'fly'; this.seq = ++HB_SEQ; this.flyT = this.t;
  this.ring(this.p.clone().addScaledVector(this.d, this.top * this.s), this.d, 0.6 * this.s, 0.22);   // launch flare
};
HopBlade.prototype.shatter = function (p, d, blastR) {
  this.shT = 0; const R = this.R;
  if (blastR > 0) {   // a Blade burst: the blast itself (big flat + upright rings, harder shards)
    this.ring(_e.copy(p).setY(this.gy + 0.04), UP, blastR, 0.5); this.ring(p, _c.set(1, 0, 0), blastR * 0.6, 0.4); this.ring(p, _c.set(0, 0, 1), blastR * 0.45, 0.35);
  }
  for (let k = 0; k < HB_SHARDS; k++) {
    this.shP[k].copy(p).add(_a.set((R() - 0.5) * 0.3, (R() - 0.5) * 0.3 + this.top * this.s * 0.4 * R(), (R() - 0.5) * 0.3));
    this.shV[k].set(R() - 0.5, R() * 0.9, R() - 0.5).normalize().multiplyScalar(3 + 6 * R());
    this.shQ[k].setFromUnitVectors(YA, _b.set(R() - 0.5, R() - 0.5, R() - 0.5).normalize());
  }
  this.ring(p, d || UP, 1.1 * this.s, 0.35); this.ring(p, _c.set(1, 0, 0), 0.8 * this.s, 0.3);
};
// its fighter landed on it (bladehop3d.js arrive): catch = vanishes into the hand with a glint, stay, shatter
HopBlade.prototype.arrive = function (mode) {
  if (mode === 'stay') return;
  const mid = this.p.clone().addScaledVector(this.d, this.top * this.s * 0.5);
  this.used = true; this.mesh.visible = this.ink.visible = false; this.trail.length = 0;
  if (mode === 'shatter') this.shatter(mid, this.d); else { this.ring(mid, UP, 0.7, 0.25); this.ring(mid, this.d, 0.45, 0.2); }
  this.endT = this.t + 0.6;
};
// taken by a chain throw / a burst: gone at once (the new blade takes over from here)
HopBlade.prototype.vanish = function () { this.used = true; this.mesh.visible = this.ink.visible = false; this.trail.length = 0; if (this.endT == null) this.endT = this.t; };
HopBlade.prototype.isBeacon = function () { return !this.used && this.phase !== 'shards' && this.phase !== 'recall' && this.phase !== 'dead' && this.launched && this.endT == null; };
HopBlade.prototype.beacons = function () {
  if (!this.isBeacon()) return [];
  const mid = this.p.clone().addScaledVector(this.d, this.top * this.s * 0.5), me = this;
  const feet = this.planted ? new THREE.Vector3(mid.x, this.gy, mid.z).addScaledVector(_a.set(-this.dl.x, 0, -this.dl.z).normalize(), 0.45) : mid.clone().setY(Math.max(this.gy, mid.y - 0.9));
  return [{kind: 'throw', field: !!this.o.scatter && this.planted, planted: this.planted, launched: true, seq: 1e6 + this.seq, at: mid, feet, hilt: this.p.clone(), dir: this.d.clone(), shape: this.shape, size: this.s,
    rgb: this.o.rgb, arriveMode: this.cfg.arrive || 'catch', obj: this, consume() { me.vanish(); }}];
};
HopBlade.prototype.pose = function () {
  _qq.setFromUnitVectors(YA, this.d); _m.compose(this.p, _qq, _s.setScalar(this.s)); this.mesh.setMatrixAt(0, _m); this.mesh.instanceMatrix.needsUpdate = true;
};
HopBlade.prototype.tick = function (ctx, dt) {
  this.frame(ctx); const t = (this.t += dt); if (dt <= 0) return true; this.n++;
  const tip = () => _p.copy(this.p).addScaledVector(this.d, this.top * this.s);
  if (this.phase === 'recall') {   // streaks to the hand, then is thrown
    const H = this.o.hand ? this.o.hand() : null;
    if (!H || this.p.distanceTo(H) <= HB_CATCH || this.n >= HB_RECALL_MAX) { if (H) this.p.copy(H); this.trail.length = 0; this.launch(ctx); }
    else { this.aim(H, this.spd * HB_RECALL_K); this.p.addScaledVector(this.v, dt); }
  } else if (this.phase === 'scatter') {   // a ballistic arc away from the blast, tumbling, then re-plants / fades
    this.v.y -= 22 * dt; this.p.addScaledVector(this.v, dt); const sp = this.v.length(), u = clamp((t - this.flyT) / 0.5);
    const tum = _c.copy(this.d).applyAxisAngle(this.spinAx, this.spinW * dt * (1 - u * 0.8));
    if (sp > 1e-4) tum.lerp(_d.copy(this.v).normalize(), this.after === 'replant' ? u * 0.5 : 0); this.d.copy(tum.normalize()); this.passed = true;
    if (tip().y <= this.gy && this.v.y < 0) {
      if (this.after === 'replant') {   // sticks in tip-first, upright-ish, and is a field hop blade again
        this.d.lerp(_d.set(this.v.x * 0.2, -1, this.v.z * 0.2).normalize(), 0.7).normalize(); if (this.d.y > -0.4) { this.d.y = -0.6; this.d.normalize(); }
        tip(); const k0 = (this.gy - _p.y) / this.d.y; this.p.addScaledVector(this.d, k0 + this.top * this.s * 0.22);
        this.v.set(0, 0, 0); this.planted = this.stopped = true; this.phase = 'planted'; this.holdTo = t + this.hold; this.dl.copy(this.d);
        const tp = tip(); this.ring(_hd.set(tp.x, this.gy + 0.03, tp.z), UP, 0.8 * this.s, 0.3);
      } else { this.p.y += this.gy - _p.y; this.v.set(0, 0, 0); this.endT = t + 0.3; this.phase = 'dead'; }
    } else if (this.after === 'fade' && t - this.flyT > 0.9 && this.endT == null) this.endT = t + 0.3;
  } else if (this.phase === 'fly') {
    const T = this.tgt(ctx, _b);
    if (!this.passed && num(this.cfg.spread_deg, 0) > 0) {   // curve back in through the target
      const want = _c.copy(T).sub(this.p); const sp0 = this.v.length();
      if (want.lengthSq() > 1e-6 && sp0 > 1e-6) { want.normalize(); const cur = _d.copy(this.v).normalize(), ang = Math.acos(clamp(cur.dot(want), -1, 1));
        if (ang > 1e-4) { const lim = Math.max(HB_HOME_MIN, ang * HB_HOME_K), ax = _e.crossVectors(cur, want); if (ax.lengthSq() > 1e-10) { ax.normalize(); this.v.applyAxisAngle(ax, Math.min(ang, lim)); } }
        this.dl.copy(this.v).normalize(); this.T0.copy(T); }
    }
    const along = _c.copy(this.p).sub(this.T0).dot(this.dl); if (along > 0) this.passed = true;
    const after = this.cfg.after || 'fly', past = num(this.cfg.past_px, 110) * HB_U;
    if (along >= past) {
      if (after === 'hang') { this.v.multiplyScalar(HB_BRAKE); if (this.v.length() * dt < HB_STOP) { this.v.set(0, 0, 0); this.stopped = true; this.phase = 'hang'; this.endT = null; this.holdTo = t + this.hold; } }
      else if (after === 'plant' && !this.dive) { this.dive = true; const sp2 = this.v.length(), h = _d.set(this.dl.x, 0, this.dl.z); if (h.lengthSq() < 1e-6) h.set(1, 0, 0); h.normalize();
        this.v.copy(h).multiplyScalar(Math.cos(HB_DIVE) * sp2).addScaledVector(UP, -Math.sin(HB_DIVE) * sp2); }
    }
    if (this.v.lengthSq() > 1e-8) this.d.copy(this.v).normalize();
    this.p.addScaledVector(this.v, dt);
    if (this.dive && tip().y <= this.gy) {   // planted: the tip sinks a fifth of the blade in
      const k0 = this.d.y < -0.05 ? (this.gy - _p.y) / this.d.y : 0;   // back to where the tip met the ground (k0 <= 0) ...
      this.p.addScaledVector(this.d, k0 + this.top * this.s * 0.2);      // ... then a fifth of the blade in
      this.v.set(0, 0, 0); this.planted = this.stopped = true; this.phase = 'planted'; this.holdTo = t + this.hold;
      const tp = tip(); this.ring(_hd.set(tp.x, this.gy + 0.03, tp.z), UP, 1.2 * this.s, 0.35);
    } else if (!this.dive && this.p.y < this.gy + 0.05 && this.v.y < 0) { this.p.y = this.gy + 0.05; this.v.y = 0; }
    if (this.phase === 'fly' && t - this.flyT > HB_FLY_S && this.endT == null) this.endT = t + 0.25;
  } else if ((this.phase === 'hang' || this.phase === 'planted') && t >= this.holdTo && this.endT == null) this.endT = t + 0.3;
  // trail
  if (this.phase === 'fly' || this.phase === 'recall' || this.phase === 'scatter') { this.trail.unshift(tip().clone()); if (this.trail.length > this.trailN + 1) this.trail.length = this.trailN + 1; }
  else if (this.trail.length) this.trail.pop();
  const w = 0.05 * this.s, tc = this.tr.instanceColor;
  for (let k = 0; k < HB_TRAIL_MAX; k++) {
    if (k >= this.trail.length - 1 || this.used) { this.tr.setMatrixAt(k, HIDE); continue; }
    const a = this.trail[k], b = this.trail[k + 1], seg = _v.copy(a).sub(b), L = seg.length(); if (L < 1e-4) { this.tr.setMatrixAt(k, HIDE); continue; }
    const u = 1 - k / Math.max(1, this.trailN); _qq.setFromUnitVectors(YA, seg.normalize()); _m.compose(a, _qq, _s.set(w * (0.3 + 0.7 * u), L, w * (0.3 + 0.7 * u)));
    this.tr.setMatrixAt(k, _m); tc.setXYZ(k, u, u, u);
  }
  this.tr.instanceMatrix.needsUpdate = true; tc.needsUpdate = true;
  // fade at the end
  const fade = this.endT == null ? 1 : 1 - sm((t - (this.endT - 0.3)) / 0.3);
  if (!this.used && this.phase !== 'shards') { _qq.setFromUnitVectors(YA, this.d); _m.compose(this.p, _qq, _s.setScalar(this.s * Math.max(0.001, fade))); this.mesh.setMatrixAt(0, _m); this.mesh.instanceMatrix.needsUpdate = true; }
  // shards
  if (this.shT >= 0) { this.shT += dt; const q = clamp(this.shT / 0.55);
    for (let k = 0; k < HB_SHARDS; k++) { if (q >= 1) { this.sh.setMatrixAt(k, HIDE); continue; }
      this.shV[k].y -= 9.8 * dt; this.shP[k].addScaledVector(this.shV[k], dt); if (this.shP[k].y < this.gy) { this.shP[k].y = this.gy; this.shV[k].multiplyScalar(0.4); this.shV[k].y = Math.abs(this.shV[k].y); }
      _m.compose(this.shP[k], this.shQ[k], _s.setScalar(this.s * 0.22 * (1 - q))); this.sh.setMatrixAt(k, _m); }
    this.sh.instanceMatrix.needsUpdate = true; if (this.phase === 'shards' && q >= 1 && this.endT == null) this.endT = t; }
  for (const m of this.rings) { const u = m.userData; if (u.age > u.life) { m.visible = false; continue; } u.age += dt; const q = clamp(u.age / u.life); m.scale.setScalar(u.size * (0.2 + 0.8 * (1 - (1 - q) ** 3))); m.material.opacity = 1 - q; }
  if ((this.phase === 'fly' || this.phase === 'scatter') && !this.used) this.hits(ctx);
  return this.endT == null || t < this.endT + 0.05 || (this.shT >= 0 && this.shT < 0.55);
};
HopBlade.prototype.hits = function (ctx) {
  const b = this.inst.fx.battle, en = (ctx && ctx.enemies) || [], R = this.o.runner; if (!b.deals_damage || !en.length) return;
  const len = this.top * this.s;
  for (const e of en) {
    if (this.hitR.indexOf(e.ref) >= 0) continue;
    const rr = (e.r || 0.4) + 0.06 * this.s;
    _v.copy(e.centre).sub(this.p); const along = clamp(_v.dot(this.d), 0, len); _hp.copy(this.p).addScaledVector(this.d, along);
    if (_hp.distanceToSquared(e.centre) > rr * rr) continue;
    R.curEnemy = e; R.defended = 0; R.landed = 0; R._ebDir = this.d;
    try { R.host.onHit(this.inst, b.damage, 1, 0, b.knockback); } catch (err) { console.error('hop blade hit', err); }
    R._ebDir = null; R.curEnemy = null;
    if (R.defended > 0 && !R.landed) continue;
    this.hitR.push(e.ref); this.ring(_hp, this.d, 0.7 * this.s, 0.25);
  }
};
HopBlade.prototype.setVisible = function (v) { [this.tr, this.sh].forEach(m => { m.visible = v; }); this.mesh.visible = this.ink.visible = v && !this.used && this.phase !== 'shards'; if (!v) this.rings.forEach(m => { m.visible = false; }); };
HopBlade.prototype.dispose = function () {
  [this.mesh, this.ink, this.tr, this.sh].forEach(m => { if (m.parent) m.parent.remove(m); });
  this.rings.forEach(m => { if (m.parent) m.parent.remove(m); m.material.dispose(); });
  [this.mat, this.inkM, this.trM].forEach(m => m.dispose());
};
HopBlade.prototype.worldFx = function () {
  if (this.used || !this.launched || this.phase === 'shards') return [];
  const b = this.inst.fx.battle;
  return [{inst: this.inst, prim: 'beam', moving: this.phase === 'fly' || this.phase === 'scatter', T: this.p.clone(), H: this.p.clone().addScaledVector(this.d, this.top * this.s), r: 0.06 * this.s, dmg: b.deals_damage ? b.damage : 0, rEnd: 0}];
};

/* ---------------------------------------------------------------- 3D card blade + speed slash
   Daniel 2026-11-29: "update the blade laser to act on a 3D plane instead of its current 2D plane. Update its fx to create
   blade slashes, whereby the speed the weapon is moving would create thicker slashing fx, it can also configure how far
   the slash fx are from the weapon". His picks: the FX Studio blade sprites with a Laser trail (no longer a flat card),
   a swept ribbon, side offset + gap behind + the point along the blade, a min / max speed range.
   One blade = a real 3D blade (the swarm's blade shapes, cel look + ink) placed every tick by fx3d.js from FX Studio's
   2D tip / angle (+ its sideways bow out of the aim plane), and a SLASH RIBBON: a crescent sheet swept along its world
   path. Each tick it moves, a sample is laid at the emitter (bs_along_pct of the blade: 0 hilt .. 100 tip) with the
   sheet's breadth direction (square to the flight in the aim plane, turned bs_sheet_deg + a seeded jitter about the
   flight) and its width from the emitter's speed THAT tick (bs_w_min_m at <= bs_spd_min m/s .. bs_w_max_m at >=
   bs_spd_max, smooth between), so a burst of speed leaves a thicker stretch. Drawn bs_side_m out along the breadth,
   starting bs_gap_m (m of path) behind the blade, n samples long, tapering to a point at both ends; flat cel bands
   (white core / colour / edge shade), stepped fade to the tail. Not moving = the ribbon runs out a sample a tick. */
const SL_MAX = 61;
const SVS = ['attribute vec2 aUV; varying vec2 vUV;', BEND_GLSL,
  'void main() { vUV = aUV; vec4 wp = modelMatrix * vec4( position, 1.0 ); gl_Position = projectionMatrix * viewMatrix * vec4( bendP( wp.xyz ), 1.0 ); }'].join('\n');
const SFS = ['uniform vec3 uCol; uniform vec3 uShade; uniform vec3 uCore; uniform float uCoreW; uniform float uAlpha; varying vec2 vUV;',
  'void main() { float u = vUV.x, v = abs( vUV.y );',
  '  float a = uAlpha * ( u < 0.4 ? 1.0 : u < 0.72 ? 0.7 : 0.4 ); if ( a <= 0.003 ) discard;',
  '  vec3 c = v < uCoreW * ( 1.0 - 0.6 * u ) ? uCore : v < 0.74 ? uCol : uShade;',
  '  gl_FragColor = vec4( c, a ); }'].join('\n');
const _sa = new THREE.Vector3(), _sb = new THREE.Vector3(), _sc = new THREE.Vector3();
/* Modelled weapons as the 3D blade (Daniel 2026-12-13, the basic weapon set): fx3d.bs_shape 'mesh:<id>' = the weapon
   model characters/weapons3d/<id>.glb (weapons3d.js pbwMesh; V3 packs them, the tools read the picked folder) instead of a
   crystal blade: its own texture in flat toon bands + ink, the planet bend, the grip at the 2D blade's hilt and its
   grip -> tip length = the 2D blade's length (radius x stretch). Per effect: bs_mesh_tint_pct = how far its colours go
   toward the effect's colour (0 = its own), bs_mesh_spin = end-over-end turns per second about its middle (a thrown
   axe; + / - = the way round), bs_mesh_roll_deg = turn about its own length (which way the edge / head faces).
   Until the model has loaded (or if it is missing) the lance stands in. */
const MESH_PRE = 'mesh:';
const meshId = sh => typeof sh === 'string' && sh.indexOf(MESH_PRE) === 0 ? sh.slice(MESH_PRE.length) : '';
let MGRAD = null;
function meshGrad() { if (MGRAD) return MGRAD; const t = new THREE.DataTexture(new Uint8Array([110, 180, 255]), 3, 1, THREE.LuminanceFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return (MGRAD = t); }
// a three.js material drawn through the planet bend (+ an ink inflate along the normals, object units)
function bendMat(m, ink) {
  m.userData.uInk = {value: 0};
  m.onBeforeCompile = sh => {
    sh.uniforms.uBend = {value: bendRef()}; sh.uniforms.uInkW = m.userData.uInk;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uInkW;\n' + BEND_GLSL)
      .replace('#include <project_vertex>', (ink ? 'transformed += normalize( normal ) * uInkW;\n' : '') +
        'vec4 mvPosition = vec4( transformed, 1.0 );\n#ifdef USE_INSTANCING\nmvPosition = instanceMatrix * mvPosition;\n#endif\n' +
        'vec4 bwp = modelMatrix * mvPosition; bwp.xyz = bendP( bwp.xyz ); mvPosition = viewMatrix * bwp; gl_Position = projectionMatrix * mvPosition;');
  };
  return m;
}
const _mq = new THREE.Quaternion(), _mx = new THREE.Vector3(), _mz = new THREE.Vector3(), _mm = new THREE.Matrix4(), _md = new THREE.Vector3(), _mh = new THREE.Vector3();
/* o = {scene, rgb [r, g, b] 0..255, shape (BLADES or 'mesh:<id>'), seed} */
function CardBlade(o) {
  this.R = rng(o.seed || 1); this.jit = this.R() * 2 - 1; this.trail = []; this.pool = []; this.pe = null; this.spd = 0;
  this.shape = BLADES.indexOf(o.shape) >= 0 ? o.shape : 'lance'; this.geo = bladeGeo(this.shape); this.top = this.geo.userData.top;
  this.mid = meshId(o.shape); this.mg = null; this.mt = 0;
  if (this.mid && typeof G.pbwMesh === 'function') {
    this.mg = new THREE.Group(); this.mg.visible = false; this.mMats = []; this.mInk = bendMat(new THREE.MeshBasicMaterial({color: 0x05070d, side: THREE.BackSide}), true);
    o.scene.add(this.mg);
    G.pbwMesh(this.mid, M => { if (!M || this.gone) return;
      const cp = M.tpl.clone(true), ms = []; cp.traverse(x => { if (x.isMesh) ms.push(x); });
      ms.forEach(x => { const src = x.material || {};
        const mt = bendMat(new THREE.MeshToonMaterial({map: src.map || null, color: src.map ? 0xffffff : (src.color || 0xcccccc), gradientMap: meshGrad()}), false);
        mt.userData.base = mt.color.clone(); this.mMats.push(mt); x.material = mt; x.frustumCulled = false; x.renderOrder = 4;
        const ink = new THREE.Mesh(x.geometry, this.mInk); ink.renderOrder = 3; ink.frustumCulled = false; x.add(ink); });
      /* guns / crossbow (PBW_MODELS ax 'x'): barrel turned onto the flight line, sized by the barrel's reach */
      const PM = G.PBW_MODELS || (typeof PBW_MODELS !== 'undefined' ? PBW_MODELS : {}), alongX = (PM[this.mid] || {}).ax === 'x' && M.max;
      if (alongX) cp.rotation.z = Math.PI / 2;
      this.mg.add(cp); this.mTop = Math.max(0.05, alongX ? M.max[0] : M.len); });
  }
  this.col = new THREE.Color(o.rgb[0] / 255, o.rgb[1] / 255, o.rgb[2] / 255);
  this.mat = celMat(false, false, 1); this.inkM = celMat(true, false, 1);
  this.mesh = new THREE.InstancedMesh(this.geo, this.mat, 1); this.ink = new THREE.InstancedMesh(this.geo, this.inkM, 1); this.ink.instanceMatrix = this.mesh.instanceMatrix;
  const g = new THREE.BufferGeometry(), pos = new Float32Array(SL_MAX * 6), uv = new Float32Array(SL_MAX * 4), ix = new Uint16Array((SL_MAX - 1) * 6);
  for (let i = 0; i < SL_MAX - 1; i++) { const a = 2 * i; ix.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], i * 6); }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aUV', new THREE.BufferAttribute(uv, 2).setUsage(THREE.DynamicDrawUsage));
  g.setIndex(new THREE.BufferAttribute(ix, 1)); g.setDrawRange(0, 0); this.sg = g;
  this.sMat = new THREE.ShaderMaterial({vertexShader: SVS, fragmentShader: SFS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: {uCol: {value: this.col.clone()}, uShade: {value: this.col.clone()}, uCore: {value: new THREE.Color(1, 1, 1)}, uCoreW: {value: 0.35}, uAlpha: {value: 0.85}, uBend: {value: bendRef()}}});
  this.slash = new THREE.Mesh(g, this.sMat);
  [this.slash, this.mesh, this.ink].forEach((m, k) => { m.frustumCulled = false; m.renderOrder = 3 + k; o.scene.add(m); });
  this.vis = true; this.mesh.setMatrixAt(0, HIDE);
}
/* s = {hilt, dir (unit), len (m), show, k (0..1 grow / fade), plane (the aim plane's normal), c (fx3d cfg), dt (s), n (samples), add (lay a sample)} */
CardBlade.prototype.step = function (s) {
  const c = s.c, dt = Math.max(1e-3, s.dt), sc = Math.max(0.02, s.len / this.top);
  // the blade
  [this.mat, this.inkM].forEach(m => { const u = m.uniforms; u.uCol.value.copy(this.col); u.uShade.value.copy(this.col).multiplyScalar(Math.max(0, c.toon_shade_pct) / 100);
    u.uCore.value.set(c.toon_core); u.uBands.value = c.toon_bands; u.uCoreT.value = clamp(c.toon_core_pct / 100, 0, 0.95); u.uInflate.value = Math.max(0, c.toon_ink_m) / Math.max(0.2, sc); });
  this.show = !!s.show && s.k > 0.001;
  let hilt = s.hilt, dir = s.dir, top = this.top, msc = sc;
  if (this.mTop) {   // a modelled weapon: spun end over end about its middle, then placed (grip at the hilt, flat faces off the aim plane)
    top = this.mTop; msc = Math.max(0.02, s.len / top); this.mt += dt;
    const spin = num(c.bs_mesh_spin, 0);
    if (spin && s.plane && s.plane.lengthSq() > 1e-8) {
      const half = msc * top / 2, M = _mh.copy(s.hilt).addScaledVector(s.dir, half);
      dir = _md.copy(s.dir).applyAxisAngle(_mz.copy(s.plane).normalize(), spin * 2 * Math.PI * this.mt).normalize(); hilt = M.addScaledVector(dir, -half);
    }
    if (this.show) {
      _mz.copy(s.plane && s.plane.lengthSq() > 1e-8 ? s.plane : UP); _mz.addScaledVector(dir, -_mz.dot(dir)); if (_mz.lengthSq() < 1e-8) _mz.set(1, 0, 0).addScaledVector(dir, -dir.x);
      _mz.normalize(); _mx.crossVectors(dir, _mz).normalize(); _mm.makeBasis(_mx, dir, _mz); _mq.setFromRotationMatrix(_mm);
      const roll = num(c.bs_mesh_roll_deg, 0); if (roll) _mq.multiply(_qr.setFromAxisAngle(YA, roll * Math.PI / 180));
      const th = Math.max(0.05, num(c.blade_thick_pct, 35) / 35);
      this.mg.position.copy(hilt); this.mg.quaternion.copy(_mq); this.mg.scale.set(msc * s.k * th, msc * s.k, msc * s.k * th);
      const tk = clamp(num(c.bs_mesh_tint_pct, 0) / 100);
      this.mMats.forEach(m => { m.color.copy(m.userData.base).lerp(this.col, tk); m.emissive.copy(this.col).multiplyScalar(0.3 * tk); });
      this.mInk.color.set(0x05070d); this.mInk.userData.uInk.value = Math.max(0, c.toon_ink_m) / Math.max(0.05, msc * s.k);
    }
    this.mg.visible = this.show && this.vis !== false; this.mesh.setMatrixAt(0, HIDE);
  } else if (this.show) { _qq.setFromUnitVectors(YA, s.dir); const th = Math.max(0.05, num(c.blade_thick_pct, 35) / 35); _m.compose(s.hilt, _qq, _s.set(sc * s.k * th, sc * s.k, sc * s.k * th)); this.mesh.setMatrixAt(0, _m); }
  else this.mesh.setMatrixAt(0, HIDE);
  this.mesh.instanceMatrix.needsUpdate = true;
  // the emitter and its speed this tick
  const E = _sa.copy(hilt).addScaledVector(dir, msc * top * num(c.bs_along_pct, 70) / 100);
  const v = this.pe ? E.distanceTo(this.pe) / dt : 0; this.pe = (this.pe || new THREE.Vector3()).copy(E);
  this.spd = v;
  const n = Math.max(0, Math.min(SL_MAX - 1, Math.round(s.n)));
  if (s.add && c.bs_slash && n > 0 && v > 0.05) {
    const a = _sb.crossVectors(dir, s.plane); if (a.lengthSq() < 1e-6) a.crossVectors(dir, UP); if (a.lengthSq() < 1e-6) a.set(1, 0, 0);
    a.normalize().applyAxisAngle(dir, (num(c.bs_sheet_deg, 0) + this.jit * num(c.bs_sheet_jit_deg, 0)) * Math.PI / 180);
    const lo = num(c.bs_spd_min, 10), hi = num(c.bs_spd_max, 100), q = hi > lo ? sm((v - lo) / (hi - lo)) : v >= hi ? 1 : 0;
    const smp = this.pool.pop() || {p: new THREE.Vector3(), a: new THREE.Vector3(), w: 0};
    smp.p.copy(E); smp.a.copy(a); smp.w = Math.max(0, lerp(num(c.bs_w_min_m, 0.06), num(c.bs_w_max_m, 0.9), q));
    this.trail.unshift(smp);
  } else if (this.trail.length) this.pool.push(this.trail.pop());
  while (this.trail.length > n + 1) this.pool.push(this.trail.pop());
  this.build(c);
};
CardBlade.prototype.build = function (c) {
  const T = this.trail, g = this.sg, pos = g.attributes.position.array, uv = g.attributes.aUV.array;
  this.sMat.uniforms.uCol.value.copy(this.col); this.sMat.uniforms.uShade.value.copy(this.col).multiplyScalar(Math.max(0, c.toon_shade_pct) / 100);
  this.sMat.uniforms.uCore.value.set(c.toon_core); this.sMat.uniforms.uCoreW.value = clamp(num(c.bs_core_pct, 35) / 100, 0, 1);
  this.sMat.uniforms.uAlpha.value = clamp(num(c.bs_alpha_pct, 85) / 100, 0, 1); this.sMat.blending = c.bs_glow ? THREE.AdditiveBlending : THREE.NormalBlending;
  if (T.length < 2 || !c.bs_slash) { g.setDrawRange(0, 0); return; }
  // arc length from the blade back; the drawn part starts gap m behind it
  let tot = 0; const d = [0]; for (let i = 1; i < T.length; i++) { tot += T[i].p.distanceTo(T[i - 1].p); d.push(tot); }
  const gap = Math.max(0, num(c.bs_gap_m, 0)), side = num(c.bs_side_m, 0), span = tot - gap;
  if (span <= 1e-3) { g.setDrawRange(0, 0); return; }
  let k = 0;
  const put = (P, A, w, dd) => {
    const u = clamp((dd - gap) / span), prof = Math.min(1, u / 0.14) * Math.pow(1 - u, 0.7), h = w * prof / 2;
    const C = _sc.copy(P).addScaledVector(A, side);
    pos[k * 6] = C.x + A.x * h; pos[k * 6 + 1] = C.y + A.y * h; pos[k * 6 + 2] = C.z + A.z * h;
    pos[k * 6 + 3] = C.x - A.x * h; pos[k * 6 + 4] = C.y - A.y * h; pos[k * 6 + 5] = C.z - A.z * h;
    uv[k * 4] = u; uv[k * 4 + 1] = 1; uv[k * 4 + 2] = u; uv[k * 4 + 3] = -1; k++;
  };
  for (let i = 1; i < T.length && k < SL_MAX; i++) {
    if (d[i] <= gap) continue;
    if (k === 0) { const f = (gap - d[i - 1]) / Math.max(1e-6, d[i] - d[i - 1]); put(_sb.copy(T[i - 1].p).lerp(T[i].p, f), T[i - 1].a, lerp(T[i - 1].w, T[i].w, f), gap); }
    if (k < SL_MAX) put(T[i].p, T[i].a, T[i].w, d[i]);
  }
  g.attributes.position.needsUpdate = true; g.attributes.aUV.needsUpdate = true; g.setDrawRange(0, Math.max(0, k - 1) * 6);
};
CardBlade.prototype.live = function () { return this.show || this.trail.length > 1; };
CardBlade.prototype.setVisible = function (v) { this.vis = !!v; this.slash.visible = this.mesh.visible = this.ink.visible = !!v; if (this.mg) this.mg.visible = !!v && !!this.show && !!this.mTop; };
CardBlade.prototype.dispose = function () {
  this.gone = true;
  [this.slash, this.mesh, this.ink, this.mg].forEach(m => { if (m && m.parent) m.parent.remove(m); });
  [this.mat, this.inkM, this.sMat].forEach(m => m.dispose()); this.sg.dispose();
  if (this.mg) { this.mMats.forEach(m => m.dispose()); this.mInk.dispose(); }   // the geometry / texture are the shared template's
};

/* ---------------------------------------------------------------- weapon swing slash (one stroke)
   Daniel 2026-11-29: "slashing motion fx, like when a character swings their blade, a visual crescent evidencing the
   swinging of a weapon which games use to damage targets". fx3d.js Runner.swingStep lays the samples (the held
   weapon's edge band each moment of the swing); this is the drawn crescent of ONE stroke: a strip of quads, outer edge
   (uv.y 1) to inner edge (0), u = 0 at the newest sample .. 1 at the oldest. Flat cel bands: a white-hot core along the
   outer (cutting) edge, the colour, a darker inner band; stepped fade to the tail; normal or additive. */
const SW_MAX = 160;
const SWFS = ['uniform vec3 uCol; uniform vec3 uShade; uniform vec3 uCore; uniform float uCoreW; uniform float uAlpha; varying vec2 vUV;',
  'void main() { float u = vUV.x, y = vUV.y;',
  '  float a = uAlpha * ( u < 0.35 ? 1.0 : u < 0.7 ? 0.72 : 0.42 ); if ( a <= 0.003 ) discard;',
  '  vec3 c = y > 1.0 - uCoreW * ( 1.0 - 0.5 * u ) ? uCore : y > 0.28 ? uCol : uShade;',
  '  gl_FragColor = vec4( c, a ); }'].join('\n');
function SwingStroke(scene) {
  const g = new THREE.BufferGeometry(), pos = new Float32Array(SW_MAX * 6), uv = new Float32Array(SW_MAX * 4), ix = new Uint16Array((SW_MAX - 1) * 6);
  for (let i = 0; i < SW_MAX - 1; i++) { const a = 2 * i; ix.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], i * 6); }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aUV', new THREE.BufferAttribute(uv, 2).setUsage(THREE.DynamicDrawUsage));
  g.setIndex(new THREE.BufferAttribute(ix, 1)); g.setDrawRange(0, 0); this.g = g;
  this.mat = new THREE.ShaderMaterial({vertexShader: SVS, fragmentShader: SWFS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: {uCol: {value: new THREE.Color(1, 1, 1)}, uShade: {value: new THREE.Color(1, 1, 1)}, uCore: {value: new THREE.Color(1, 1, 1)}, uCoreW: {value: 0.3}, uAlpha: {value: 0.9}, uBend: {value: bendRef()}}});
  this.m = new THREE.Mesh(g, this.mat); this.m.frustumCulled = false; this.m.renderOrder = 6; scene.add(this.m);
}
/* look = {rgb [0..255], core '#rrggbb', coreW 0..1, alpha 0..1, shade 0..1, glow}; quads = [[outer Vector3, inner Vector3, u], ...] newest first */
SwingStroke.prototype.set = function (look, quads) {
  const u = this.mat.uniforms; u.uCol.value.setRGB(look.rgb[0] / 255, look.rgb[1] / 255, look.rgb[2] / 255); u.uShade.value.copy(u.uCol.value).multiplyScalar(look.shade);
  u.uCore.value.set(look.core); u.uCoreW.value = look.coreW; u.uAlpha.value = look.alpha; this.mat.blending = look.glow ? THREE.AdditiveBlending : THREE.NormalBlending;
  const pos = this.g.attributes.position.array, uv = this.g.attributes.aUV.array, n = Math.min(SW_MAX, quads.length);
  for (let k = 0; k < n; k++) { const q = quads[k], O = q[0], I = q[1];
    pos[k * 6] = O.x; pos[k * 6 + 1] = O.y; pos[k * 6 + 2] = O.z; pos[k * 6 + 3] = I.x; pos[k * 6 + 4] = I.y; pos[k * 6 + 5] = I.z;
    uv[k * 4] = q[2]; uv[k * 4 + 1] = 1; uv[k * 4 + 2] = q[2]; uv[k * 4 + 3] = 0; }
  this.g.attributes.position.needsUpdate = true; this.g.attributes.aUV.needsUpdate = true; this.g.setDrawRange(0, n > 1 ? (n - 1) * 6 : 0);
};
SwingStroke.prototype.setVisible = function (v) { this.m.visible = !!v; };
SwingStroke.prototype.dispose = function () { if (this.m.parent) this.m.parent.remove(this.m); this.mat.dispose(); this.g.dispose(); };

/* Starter presets (FX Studio 3D only, group "Ethereal blades 3D"): the five looks Daniel picked from the concept page,
   each a mix of the dropdowns above, so any part can be swapped. One sprite blade = the swarm (its 2D copy is hidden). */
const eff = (name, c1, fx3d, battle) => ({prim: 'sprite', name, tag: 'blade', anchor: 'figure', offset: [0, 0], motion: {kind: 'static'}, blend: 'normal',
  color: {mode: 'solid', c1}, params: {shape: 'blade', radius: 2, stretch: 8, hot: true, fade: false, lodge_ms: 0},
  battle: Object.assign({deals_damage: true, damage: 2, pierce: true, rehit_ticks: 6, knockback: 2}, battle || {}),   // rehit 6 = the swarm lands on one body at most every ~0.1 s
  fx3d: Object.assign({eb_swarm: true, toon_core_pct: 34, toon_ink_m: 0.02}, fx3d)});
const PRESETS = [
  {name: 'Halo Lances', group: 'Ethereal blades 3D', desc: 'Ten rune circles open behind the shoulders; slim lances of light lock into three counter-turning halo rings, then fire ring by ring and break into light',
   effects: [eff('Halo Lances', '#8fd8ff', {eb_blade: 'lance', eb_portal: 'runes', eb_form: 'halo', eb_strike: 'volley', eb_count: 180})]},
  {name: 'Rift Storm', group: 'Ethereal blades 3D', desc: 'Rifts tear open round the caster; prism crystal katanas whirl in an uneven storm, then spiral in round the target and dive',
   effects: [eff('Rift Storm', '#c69bff', {eb_blade: 'katana', eb_portal: 'rift', eb_form: 'storm', eb_strike: 'drill', eb_hue: 'prism', eb_hue_spread: 150, eb_count: 200, toon_core_pct: 30})]},
  {name: 'Sky Gate Rain', group: 'Ethereal blades 3D', desc: 'A rippling gate opens over the target; spectral greatswords hang tip-down beneath it, fall in waves and stay planted as a sword field',
   effects: [eff('Sky Gate Rain', '#9fe7ff', {eb_blade: 'great', eb_portal: 'ripple', eb_form: 'canopy', eb_strike: 'rain', eb_count: 120, eb_after_ms: 2000, toon_core_pct: 28}, {damage: 4, knockback: 3})]},
  {name: 'Seraph Wings', group: 'Ethereal blades 3D', desc: 'A sun mandala on the back; feather sabres build two beating wings, then peel off from the tips and spiral down onto the target',
   effects: [eff('Seraph Wings', '#ffd77a', {eb_blade: 'feather', eb_portal: 'mandala', eb_form: 'wings', eb_strike: 'helix', eb_count: 160, toon_core_pct: 32})]},
  {name: 'Constellation Cage', group: 'Ethereal blades 3D', desc: 'Star points bloom round the target; void star blades form a turning cage tied to the hand by light threads, slam shut, hold, then burst out',
   effects: [eff('Constellation Cage', '#b9a8ff', {eb_blade: 'star', eb_portal: 'star', eb_form: 'cage', eb_strike: 'converge', eb_invert: true, eb_threads: true, eb_count: 220}, {damage: 12, knockback: 4})]}
];

/* 3D blade + slash presets (Daniel 2026-11-29, FX Studio 3D only, group "3D blade + slash"): FX Studio blade sprites thrown
   at the target with Render 3d, so each is a CardBlade (fx3d.js blade3) with its bowed 3D route and speed slash. */
const b3 = (name, c1, f, o) => ({prim: 'sprite', name, tag: 'blade', anchor: 'figure', offset: o.at || [0, -30], start_frame: f, end_frame: f + 1, life_ticks: o.life || 70, blend: 'normal',
  color: {mode: 'solid', c1}, motion: {kind: 'travel', aim: 'target', speed: o.spd},
  params: {shape: 'blade', radius: o.r || 2.5, stretch: o.st || 7, hot: true, halo: false, fade: false, lodge_ms: o.lodge == null ? 500 : o.lodge, blade_orient: 'motion', spawn_style: 'none', laser_trail: o.trail || 18},
  battle: Object.assign({deals_damage: true, damage: 4, pierce: false, rehit_ticks: 0, knockback: 3, blockable: true, deflectable: true, armed: 1}, o.battle || {}),
  fx3d: Object.assign({render: '3d', toon_core_pct: 34, toon_ink_m: 0.02}, o.fx3d || {})});
const BLADE3_PRESETS = [
  {name: 'Slash Throw', group: '3D blade + trail', desc: 'One crystal katana hurled at the target; it bows out of line in 3D and back in, leaving a trail that swells with its speed',
   effects: [b3('Slash Throw', '#8fd8ff', 2, {spd: 16, at: [10, -36], fx3d: {bs_shape: 'katana', bs_bow_m: 1.5}})]},
  {name: 'Blade Fan', group: '3D blade + trail', desc: 'Five lances leave from round the shoulders a beat apart, each bowing out a different way in 3D, crossing as they converge on the target',
   effects: [[-26, -18, 0], [-10, -46, 2], [6, -60, 4], [18, -42, 6], [28, -16, 8]].map((q, i) => b3('Blade Fan ' + (i + 1), '#b9a8ff', 2 + q[2], {spd: 14 + (i % 2) * 3, at: [q[0], q[1]],
     fx3d: {bs_shape: 'lance', bs_bow_m: 2.6, bs_sheet_jit_deg: 45, bs_w_max_m: 0.7}}))},
  {name: 'Thunder Volley', group: '3D blade + trail', desc: 'Six feather sabres fired at blistering, uneven speed; big bows, glowing trails that flare thick wherever a blade is fastest',
   effects: [[0, 14], [3, 26], [5, 18], [8, 30], [9, 22], [12, 34]].map((q, i) => b3('Thunder Volley ' + (i + 1), '#ffd77a', 2 + q[0], {spd: q[1], at: [4 * (i % 3) - 4, -30 - 9 * (i % 2)], trail: 22,
     battle: {damage: 3, knockback: 2}, fx3d: {bs_shape: 'feather', bs_bow_m: 3.2, bs_sheet_jit_deg: 60, bs_spd_min: 40, bs_spd_max: 120, bs_w_min_m: 0.08, bs_w_max_m: 1.4, bs_glow: true, bs_alpha_pct: 75}}))},
  {name: 'Heavy Cleaver', group: '3D blade + trail', desc: 'A slow spinning-weight greatsword that ploughs through; a broad trail laid from its middle, set off to one side and a step behind it',
   effects: [b3('Heavy Cleaver', '#ff7a4a', 3, {spd: 9, r: 4, st: 7, at: [0, -50], life: 110, lodge: 900, battle: {damage: 14, knockback: 9, pierce: true},
     fx3d: {bs_shape: 'great', bs_bow_m: 0.8, bs_along_pct: 50, bs_side_m: 0.3, bs_gap_m: 0.5, bs_spd_min: 8, bs_spd_max: 40, bs_w_min_m: 0.3, bs_w_max_m: 1.6, bs_sheet_jit_deg: 10, blade_thick_pct: 45}})]}
];

/* Modelled weapon throws (Daniel 2026-12-13, FX Studio 3D group "Weapons 3D"): one preset per basic weapon model
   (characters/weapons3d, weapons3d.js PBW_MODELS), each a 3D blade (bs_shape 'mesh:<id>') thrown at the target at its
   own size (radius x stretch = its grip -> tip length), with a trail; blades fly point first, axes / blunt / staves /
   shields turn end over end. Every setting stays editable (the 3D blade list swaps the model). The 2D sprite behind it
   still does the hits. [id, grip -> tip m, turns / s, colour, speed, damage, knockback, lodge ms] */
const WEAPON_THROWS = [
  ['kk_sword', 0.93, 0, '#cfe6ff', 15, 6, 3, 600], ['kk_greatsword', 1.34, 0, '#ffd27a', 11, 12, 7, 900], ['ph_katana', 0.88, 0, '#e8f0ff', 18, 7, 3, 600],
  ['kk_dagger', 0.43, 0, '#b8ffd9', 22, 3, 1, 400], ['kk_axe', 0.73, 2.6, '#ff9a5a', 13, 8, 5, 700], ['kk_great_axe', 1.06, 1.8, '#ff6a3a', 10, 13, 8, 900],
  ['ph_mace', 0.67, 2.2, '#ffcf8a', 12, 9, 6, 0], ['ph_war_hammer', 0.73, 2.0, '#9fd0ff', 12, 10, 7, 0], ['kk_staff', 1.0, 1.4, '#9dff7a', 13, 6, 4, 0],
  ['kk_wand', 0.39, 3.0, '#d69bff', 18, 3, 1, 0], ['kk_crossbow', 0.66, 0.8, '#ffe58a', 12, 4, 2, 0], ['kk_shield', 0.31, 3.2, '#8fc4ff', 14, 6, 6, 0],
  ['kk_shield_spiked', 0.34, 3.2, '#ff8f8f', 14, 8, 6, 0],
  /* second round (Daniel 2026-12-13): polearms, more swords / axes / hammers, bow, guns */
  ['q_claymore', 1.34, 0, '#ffe0a0', 11, 12, 7, 900], ['oga_double_sword', 0.98, 0, '#d8e6ff', 15, 8, 4, 600],
  ['oga_double_blade', 1.19, 2.4, '#ff7ad9', 14, 11, 5, 0], ['q_spear', 1.51, 0, '#c8ff9a', 20, 10, 6, 900],
  ['gen_lance', 2.42, 0, '#ffd86a', 17, 14, 10, 0], ['q_scythe', 0.95, 2.0, '#b48cff', 12, 11, 6, 0],
  ['q_double_axe', 1.05, 2.2, '#ff7a4a', 11, 13, 8, 900], ['q_double_hammer', 0.87, 1.8, '#9ab8ff', 10, 14, 10, 0],
  ['q_bow', 0.6, 2.8, '#d6ffb0', 15, 4, 2, 0], ['q_sniper', 0.89, 1.2, '#cfd6e0', 12, 6, 4, 0],
  ['q_shotgun', 0.73, 1.4, '#e0c49a', 12, 6, 4, 0], ['q_rifle', 0.85, 1.4, '#b0c0b0', 12, 6, 4, 0],
  ['q_smg', 0.49, 2.0, '#a0a8c0', 14, 5, 3, 0], ['q_revolver', 0.27, 2.6, '#e0d0a0', 16, 4, 2, 0]];
const WEAPON_PRESETS = WEAPON_THROWS.map(([id, reach, spin, col, spd, dmg, kb, lodge]) => {
  const M = (G.PBW_MODELS && G.PBW_MODELS[id]) || (typeof PBW_MODELS !== 'undefined' && PBW_MODELS[id]) || {name: id};
  const nm = String(M.name || id).replace(/ \((low-poly|detailed)\)$/, '');
  return {name: nm + ' throw', group: 'Weapons 3D', desc: 'The ' + nm.toLowerCase() + ' model hurled at the target' + (spin ? ', turning end over end' : ', point first') +
      ', with a trail that swells with its speed. Swap the model in 3D blade; Spin / Roll / Tint under it',
    effects: [b3(nm + ' throw', col, 2, {spd, r: Math.max(0.3, 1.94 * reach), st: 4, at: [8, -34], life: 80, lodge, trail: 16, battle: {damage: dmg, knockback: kb, pierce: false},
      fx3d: {bs_shape: MESH_PRE + id, bs_mesh_spin: spin, bs_bow_m: spin ? 0.9 : 1.3, bs_w_min_m: 0.05, bs_w_max_m: 0.5, bs_spd_min: 10, bs_spd_max: 60, bs_along_pct: spin ? 50 : 80, toon_ink_m: 0.012}})]};
});

// how long a swarm with these settings lives (ms), same timeline as Swarm
function lengthMs(c) { const o = norm(c), end = o.eb_strike === 'converge' ? 'burst' : o.eb_end === 'auto' ? AUTO_END[o.eb_strike] : o.eb_end;
  return (o.eb_spawn_ms / 1000 + 0.6 + o.eb_hold_ms / 1000 + o.eb_strike_ms / 1000 + 1.3 + (end === 'plant' ? o.eb_after_ms / 1000 : 0.2) + 0.6) * 1000; }

G.EBLADE3D = {MESH_PRE, meshId, DEF, RANGE, BURSTS, BURST_AFTER, BLADES, PORTALS, FORMS, STRIKES, ENDS, HUES, MAX, PRESETS, norm, isSwarm, lengthMs, Swarm, HopBlade, CardBlade, SwingStroke, SW_MAX, BLADE3_PRESETS, WEAPON_PRESETS};
})(window);

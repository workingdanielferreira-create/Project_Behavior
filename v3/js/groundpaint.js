'use strict';
/* Ground paint 3D (Mr D 2026-12-27: "the art of a great texture paint is the art of making it impossible to tell that it's a
   painted texture").

   Draws the strokes of the Asset painter's Paths & ground brushes, for World Studio 3D and the game. js/worldpaint.js owns
   the brushes, their pictures and the dabs; load this right after it. What gives a painted texture away, and what is done here:
   - THE REPEAT. Loose ground (sand, gravel, leaves ...) is laid from random patches of its picture, turned and shifted, that
     melt into each other where the grain allows (stochastic hex tiling: Heitz & Neyret 2018, Mikkelsen 2022). Laid ground
     (bricks, cobbles, planks) keeps its rows, but every row starts somewhere else and has its own tone, so no two metres are
     the same. Over that lie three sizes of slow light / dark and warm / cool change that belong to the world, not to the tile.
   - THE SEAMS. Loose ground is mapped on the planet, not on the stroke: strokes side by side, crossings and corners are one
     surface. Laid ground follows the stroke; a patch, a scribble or a loop gets one straight field of it.
   - THE EDGE. No cut-out line: the edge wanders, thins out through the grain (sand trails off in specks, grass comes up in the
     joints before the last stones stop), with a fringe of trodden earth round laid ground.
   - THE SHINE-ON. It takes the light of the slope it lies on, and worn spots let the planet's own ground through.
   Dab keys: r, s (texture size %), e (edge softness %, 100 = that ground's own), w (wear %, 100 = its own), n (tufts and
   stones along the edge %, 100 = its own), k (stroke). */
const GroundPaint = (function () {
const V3 = () => new THREE.Vector3(), WP = () => WorldPaint, FACE = [[0, 1, 2, 1], [0, 1, 2, -1], [1, 2, 0, 1], [1, 2, 0, -1], [2, 0, 1, 1], [2, 0, 1, -1]];
/* how each ground behaves. mode: loose = random patches (n = patches per tile) | rows = rows between the joints J (pixels of
   the 512 px picture; cols = the rows stand upright in it, planks) | snap = a lattice, shifted by whole cells | herring = every brick laid by the shader, its
   clay from a random spot of the picture `grain`.
   edge = width of the fading edge (share of the radius), wear = how much of the planet shows through, tone = brightness spread */
const KIND = {
  gravel: {mode: 'loose', n: 1.1, edge: .5, wear: .3}, tar: {mode: 'loose', n: .8, turn: 0, edge: .16, wear: .12}, sand: {mode: 'loose', n: 1.2, edge: .75, wear: .35}, beaten: {mode: 'loose', n: 1, edge: .7, wear: .4},
  rocky: {mode: 'loose', n: 1, edge: .6, wear: .35}, grass: {mode: 'loose', n: 1.2, green: .45, edge: .8, wear: .5}, river_cobble: {mode: 'loose', n: .8, sharp: 1, edge: .3, wear: .25, soil: 1}, stony_dirt: {mode: 'loose', n: 1, edge: .6, wear: .35},
  flagstone: {mode: 'loose', n: .7, sharp: 1, edge: .3, wear: .25, soil: 1}, crazy_paving: {mode: 'loose', n: .7, sharp: 1, edge: .3, wear: .25, soil: 1}, woodchip: {mode: 'loose', n: 1.1, edge: .55, wear: .3}, mud: {mode: 'loose', n: 1, grit: 1.5, under: .6, edge: .7, wear: .25},
  snow: {mode: 'loose', n: .9, grit: 1.2, under: .15, edge: .7, wear: .15}, leaves: {mode: 'loose', n: 1.2, grit: 1.5, under: .5, edge: .8, wear: .3}, cracked_mud: {mode: 'loose', n: .8, sharp: 1, edge: .5, wear: .2}, red_sand: {mode: 'loose', n: 1.2, edge: .75, wear: .3},
  cobble: {mode: 'rows', J: [3, 81, 151, 225, 301, 367, 445], edge: .3, wear: .25, soil: 1}, pavement: {mode: 'rows', J: [0, 51, 102, 153, 205, 257, 308, 359, 411, 461], edge: .2, wear: .18, soil: 1},
  brick: {mode: 'rows', J: [26, 53, 81, 109, 138, 166, 194, 223, 252, 281, 311, 340, 368, 397, 425, 453, 482, 510], edge: .22, wear: .2, soil: 1}, yellow_brick: {mode: 'rows', far: .72, J: [27, 73, 123, 166, 210, 257, 303, 347, 396, 444, 489], edge: .22, wear: .18, soil: 1},
  mossy_cobble: {mode: 'rows', J: [21, 54, 91, 120, 156, 185, 218, 256, 294, 330, 358, 394, 429, 466, 496], edge: .32, wear: .35, soil: 1}, slabs: {mode: 'rows', J: [0, 85, 170, 256, 341, 426], edge: .16, wear: .15, soil: 1},
  overgrown_cobble: {mode: 'rows', J: [1, 24, 49, 68, 88, 111, 136, 163, 187, 211, 234, 257, 280, 305, 324, 344, 367, 392, 419, 443, 466, 490], edge: .36, wear: .5, soil: 1},
  boardwalk: {mode: 'rows', cols: 1, J: [30, 86, 143, 201, 257, 316, 372, 431, 488], edge: .06, wear: 0, tone: .16}, hex: {mode: 'snap', cell: [9, 5], edge: .2, wear: .16, soil: 1}, herringbone: {mode: 'herring', grain: 'beaten', edge: .22, wear: .2, soil: 1}};
const DEF = {mode: 'loose', n: 1, edge: .5, wear: .25}, kindOf = k => KIND[k] || DEF, laid = k => kindOf(k).mode !== 'loose';

/* ---------------------------------------------------------------- the shader */
const NOISE = `
uniform float uTile, uEdge, uWear, uTone; uniform vec3 uDirt, uOwn;
varying vec3 vGp; varying vec3 vGq;
float gH1( vec3 p ) { p = fract( p * .1031 ); p += dot( p, p.zyx + 31.32 ); return fract( ( p.x + p.y ) * p.z ); }
vec2 gH2( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * vec3( .1031, .1030, .0973 ) ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.xx + q.yz ) * q.zy ); }
float gN( vec3 p ) { vec3 i = floor( p ), f = fract( p ); f = f * f * ( 3. - 2. * f );
  return mix( mix( mix( gH1( i ), gH1( i + vec3( 1, 0, 0 ) ), f.x ), mix( gH1( i + vec3( 0, 1, 0 ) ), gH1( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
    mix( mix( gH1( i + vec3( 0, 0, 1 ) ), gH1( i + vec3( 1, 0, 1 ) ), f.x ), mix( gH1( i + vec3( 0, 1, 1 ) ), gH1( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z ); }
float gLum( vec3 c ) { return dot( c, vec3( .3, .59, .11 ) ); }
`;
// loose: three overlapping hexes of the picture, each shifted (and turned) at random, melted together by the grain
const LOOSE = `
vec3 gHex( vec2 uv, vec2 cell, float w, vec2 dx, vec2 dy ) { vec2 h = gH2( cell + 17. ); float a = ( h.x * 6.2832 ) * G_TURN; mat2 m = mat2( cos( a ), - sin( a ), sin( a ), cos( a ) );
  return texture2DGradEXT( map, m * uv + gH2( cell * 1.7 + 5. ) * 7., m * dx, m * dy ).rgb; }
vec3 gLoose( vec2 uv ) { vec2 dx = dFdx( uv ), dy = dFdy( uv ), st = uv * G_N, sk = vec2( st.x + st.y * .57735, st.y * 1.1547 ), id = floor( sk ); vec3 t = vec3( fract( sk ), 0. ); t.z = 1. - t.x - t.y;
  vec3 w; vec2 a, b, c; if ( t.z > 0. ) { w = vec3( t.z, t.y, t.x ); a = id; b = id + vec2( 0, 1 ); c = id + vec2( 1, 0 ); } else { w = vec3( - t.z, 1. - t.y, 1. - t.x ); a = id + 1.; b = id + vec2( 1, 0 ); c = id + vec2( 0, 1 ); }
  vec3 A = gHex( uv, a, w.x, dx, dy ), B = gHex( uv, b, w.y, dx, dy ), C = gHex( uv, c, w.z, dx, dy ), l = vec3( gLum( A ), gLum( B ), gLum( C ) );
  float near = 1. - smoothstep( .15, .8, max( length( dx ), length( dy ) ) * 40. ); w = pow( w, vec3( mix( 3., G_SHARP, near ) ) ) * mix( vec3( 1. ), pow( max( l, .02 ), vec3( 3. ) ), near ); w /= w.x + w.y + w.z; return A * w.x + B * w.y + C * w.z; }
vec3 gGround( out float row ) { row = .5; vec3 n = normalize( vGp ), a = abs( n ), w = pow( a, vec3( 14. ) ); w /= w.x + w.y + w.z; float R = length( vGp ) / uTile; vec3 c = vec3( 0. ); float s = 0.;
  vec2 ux = vec2( atan( n.y, a.x ), atan( n.z, a.x ) ) * R + 3.1, uy = vec2( atan( n.z, a.y ), atan( n.x, a.y ) ) * R + 11.7, uz = vec2( atan( n.x, a.z ), atan( n.y, a.z ) ) * R + 23.3;
  vec3 cx = vec3( 0. ), cy = vec3( 0. ), cz = vec3( 0. );
  if ( w.x > .03 ) { cx = gLoose( ux ); c += cx * w.x; s += w.x; } if ( w.y > .03 ) { cy = gLoose( uy ); c += cy * w.y; s += w.y; } if ( w.z > .03 ) { cz = gLoose( uz ); c += cz * w.z; s += w.z; } return c / s; }
`;
// rows: which row of joints this is, and that row's own shift, direction and tone
const ROWS = `
uniform float uJ[ G_J ];
vec3 gGround( out float row ) { vec2 q = vGq.xy / uTile; float v = q.y, f = fract( v ), b = floor( v ); int k = G_J - 1; if ( f < uJ[ 0 ] ) b -= 1.; else for ( int i = 0; i < G_J; i ++ ) { if ( f >= uJ[ i ] ) k = i; }
  vec2 h = gH2( vec2( b * 31. + float( k ), 7. ) ); row = gN( vec3( ( q.x + h.x * 37. ) * ( G_COLS ? .7 : 3.5 ), b * 31. + float( k ) * 1.7, 5. ) ) * 1.6 - .3; float s = h.y > .5 ? 1. : - 1.; vec2 d = vec2( s, 1. ), t = vec2( q.x * s + h.x * 9., v ), gx = dFdx( q ) * d, gy = dFdy( q ) * d;
  return texture2DGradEXT( map, G_COLS ? t.yx : t, G_COLS ? gx.yx : gx, G_COLS ? gy.yx : gy ).rgb; }
`;
const SNAP = `
vec3 gGround( out float row ) { row = .5; vec2 uv = vGq.xy / uTile, dx = dFdx( uv ), dy = dFdy( uv ), st = uv * 1.3, i = floor( st ), f = smoothstep( .3, .7, fract( st ) ), C = vec2( G_CELL );
  #define G_AT( o ) texture2DGradEXT( map, uv + floor( gH2( i + o ) * C ) / C, dx, dy ).rgb
  return mix( mix( G_AT( vec2( 0, 0 ) ), G_AT( vec2( 1, 0 ) ), f.x ), mix( G_AT( vec2( 0, 1 ) ), G_AT( vec2( 1, 1 ) ), f.x ), f.y ); }
`;
// herringbone: 3 : 1 bricks at 45 degrees, laid one by one, so no two stretches are alike (a photo of it has no lattice to jump by)
const HERRING = `
vec3 gGround( out float row ) { vec2 p = mat2( .7071, .7071, - .7071, .7071 ) * vGq.xy / ( uTile * .052 ), c = floor( p ), f = p - c, dx = dFdx( p ), dy = dFdy( p ); float k = mod( c.x - c.y, 6. ), px = max( length( dx ), length( dy ) ), al; vec2 id, q;
  if ( k < 3. ) { id = c - vec2( k, 0. ); q = vec2( k + f.x, f.y ); } else { al = 5. - k; id = c - vec2( 0., al ); q = vec2( al + f.y, 1. - f.x ); dx = dx.yx; dy = dy.yx; id += .5; }
  vec2 h = gH2( id ), h2 = gH2( id + 91. ); q.y += ( h.x - .5 ) * .10 + sin( q.x * 2. + h.y * 6. ) * .025; vec3 g = texture2DGradEXT( map, q * .07 + h * 7., dx * .07, dy * .07 ).rgb / G_CLAY;
  g = uOwn * mix( vec3( 1. ), g, .8 ) * ( .74 + h.y * .46 ) * mix( vec3( 1. ), vec3( 1.12, .98, .84 ), h2.x * h2.x ) * mix( vec3( 1. ), vec3( .88, .92, 1.02 ), step( .86, h2.y ) );
  vec2 e = min( q, vec2( 3., 1. ) - q ); float w = .07 + .05 * gN( vec3( p * 1.7, 3. ) ), d = min( e.x, e.y ) - .05 * smoothstep( .25, 0., max( e.x, e.y ) ), j = smoothstep( w - px * .6, w + .05 + px * .6, d ); g *= 1. + ( smoothstep( .30, w, q.y ) * .10 - smoothstep( .70, 1. - w, q.y ) * .14 ) * ( 1. - smoothstep( .2, .7, px ) );
  row = .5; return mix( uOwn * .50, g, mix( j, .86, smoothstep( .5, 1.4, px ) ) ); }
`;
/* s = metres inside the brush (vGq.z), below 0 outside. The edge line wanders by noise of two sizes; the grain decides which
   stone or grain goes last; wear thins it out inside too */
const PAINT = `
{ float row, s = vGq.z, gPx = length( fwidth( vGp ) ) / uTile * 512.;
  #ifdef G_MASK
  if ( s < - 2.3 * uEdge ) discard;
  #endif
  vec3 g = gGround( row ); g = mix( g, uOwn, smoothstep( 4., 22., gPx ) * G_FAR ); float l = gLum( g );
  float big = gN( vGp * .11 ), mid = gN( vGp * .37 + 9. ), sml = gN( vGp * 1.4 + 31. ), fine = gN( vGp * 5.3 );
  g *= 1. + ( big - .5 ) * .30 + ( mid - .5 ) * .22 + ( sml - .5 ) * .12 + ( row - .5 ) * uTone; g = mix( g, g * vec3( 1.10, 1., .84 ), smoothstep( .35, .8, gN( vGp * .21 + 57. ) ) * .7 );
  // anime3d.js pulls the ground toward uOwn after this line while the anime filter paints flat: PB_FLAT
  #ifdef G_MASK
  float wob = ( gN( vGp * .8 + 3. ) - .5 ) * 1.5 + ( sml - .5 ) * .9 + ( fine - .5 ) * .5, grain = ( l / max( G_MEAN, .05 ) - 1. ) * G_GRAIN;
  float t = min( s / uEdge, 1.6 ) + wob * .55, lim = s / uEdge; float thin = smoothstep( .62 - uWear * .28, .9 - uWear * .2, mid * .55 + sml * .3 + fine * .15 + ( gN( vGp * .06 + 80. ) - .5 ) * .35 ) * uWear;
  t -= thin * 2.4; float a = smoothstep( - .12, G_SOFT, t + grain ) * smoothstep( -1.6, -1.1, lim );
  #ifdef G_SOIL
  float e = smoothstep( -.1, .9, min( s / uEdge, 1.6 ) + .55 + wob * .7 - thin * .9 + ( ( gN( vGp * 9. ) - .5 ) * 1.3 + ( gN( vGp * 24. ) - .5 ) * 1.2 ) * ( 1. - .75 * smoothstep( 4., 16., gPx ) ) ) * .85 * smoothstep( -2.3, -1.6, lim ); vec3 so = uDirt * ( .74 + sml * .22 + fine * .16 + gN( vGp * 17. ) * .24 ); float o = a + ( 1. - a ) * e; g = mix( so, g, a / max( o, 1e-3 ) ); a = o;
  #else
  g = mix( mix( g, uDirt, .35 ), g, smoothstep( .2, 1., a ) );   // the last grains lie in trodden, shaded ground: a soft fringe under them
  float e = smoothstep( -.35, .75, min( s / uEdge, 1.6 ) + wob * .55 - thin * 1.8 + ( gN( vGp * 11. ) - .5 ) * .9 + ( gN( vGp * 27. ) - .5 ) * .9 ) * G_UNDER * smoothstep( -1.7, -.9, lim ), o = a + ( 1. - a ) * e; g = mix( mix( uDirt, uOwn, .45 ) * ( .72 + fine * .2 ), g, a / max( o, 1e-3 ) ); a = o;
  #endif
  if ( a < .01 ) discard; diffuseColor.a *= a;
  #endif
  diffuseColor.rgb *= g; }
`;
const TONE = 0xbab4a2;   // takes back what the planet's bright, bluish lights add, so the pictures keep their own colours
// and the air of the world they lie in: a dusk or a lava planet colours them, a clear day hardly
function toneOf(w) { const f = new THREE.Color(w.pal.fog), m = Math.max(f.r, f.g, f.b, .01), dark = f.r * .3 + f.g * .59 + f.b * .11 < .4; f.multiplyScalar((dark ? .92 : 1) / m); return new THREE.Color(TONE).multiply(new THREE.Color(1, 1, 1).lerp(f, dark ? .36 : .1)); }
// width of the fading edge in metres. Even at softness 0 it stays a little ragged, never a cut-out line
const edgeOf = (K, r, e) => Math.max(.12, Math.min(2.6, K.edge * r)) * Math.max(K.cols ? .1 : .3, (e == null ? 100 : e) / 100);
function meanOf(k) { const c = new THREE.Color((WP().PATHS.find(p => p[0] === k) || [])[3] || '#888'); return c.r * .3 + c.g * .59 + c.b * .11; }
/* a material of ground k. o = {s (size %), e, w (%), r (radius), mask (false = all over: the covers of js/cover3d.js), opts} */
function material(w, k, o) { const K = kindOf(k), P = WP().PATHS.find(p => p[0] === k), tile = Math.max(.1, P[4] * (o.s || 100) / 100), mask = o.mask !== false, mean = meanOf(k), J = K.J && K.J.map(j => K.cols ? j / 512 : 1 - j / 512).map(v => v >= 1 ? 0 : v).sort((a, b) => a - b);
  const edge = edgeOf(K, o.r || 1.6, o.e) + .03;
  const m = w.nbMat(new THREE.MeshToonMaterial(Object.assign({color: toneOf(w), map: WP().groundTex(K.grain || k), gradientMap: w.grad, extensions: {derivatives: true, shaderTextureLOD: true}}, mask ? {depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6} : {}, o.opts || {})));
  const num = v => { const s = String(+v); return /[.e]/.test(s) ? s : s + '.'; }, defs = [`#define G_MEAN ${num(mean.toFixed(3))}`, `#define G_GRAIN ${num(K.grit || (K.soil ? 1.9 : 2.4))}`, `#define G_FAR ${num(K.far || .5)}`, `#define G_UNDER ${num(K.under == null ? .42 : K.under)}`, `#define G_SOFT ${K.soil ? '.16' : '.42'}`];
  if (mask) defs.push('#define G_MASK'); if (K.soil) defs.push('#define G_SOIL'); let fn = '';
  if (K.mode === 'loose') { defs.push(`#define G_N ${num(K.n || 1)}`, `#define G_TURN ${K.turn === 0 ? '0.' : '1.'}`, `#define G_SHARP ${K.sharp ? '18.' : '6.'}`); fn = LOOSE; }
  else if (K.mode === 'rows') { defs.push(`#define G_J ${J.length}`, `#define G_COLS ${K.cols ? 'true' : 'false'}`); fn = ROWS; } else if (K.mode === 'snap') { defs.push(`#define G_CELL ${num(K.cell[0])}, ${num(K.cell[1])}`); fn = SNAP; } else { const [q, W] = [new THREE.Color((WP().PATHS.find(p => p[0] === K.grain) || [])[3]), v => num(v.toFixed(3))]; defs.push(`#define G_CLAY vec3( ${W(q.r)}, ${W(q.g)}, ${W(q.b)} )`); fn = HERRING; }
  const U = {uTile: {value: tile}, uEdge: {value: edge}, uWear: {value: K.wear * Math.max(0, o.w == null ? 100 : o.w) / 100}, uTone: {value: K.tone || .08}, uDirt: {value: new THREE.Color(w.pal.dirt)}, uOwn: {value: new THREE.Color(P[3])}}; if (J) U.uJ = {value: J};
  if (K.green) { const g = new THREE.Color(w.pal.grass[0]), q = U.uOwn.value; m.color.multiply(new THREE.Color(...['r', 'g', 'b'].map(c => 1 + K.green * (g[c] / Math.max(.05, q[c]) - 1)))); }   // the path's grass takes after the planet's own
  m.userData.gp = U; m.customProgramCacheKey = () => 'pbGround' + defs.join('') + (o.key || '');
  m.onBeforeCompile = sh => { Object.assign(sh.uniforms, U);
    sh.vertexShader = (mask ? 'attribute vec3 gq;\n' : '') + 'varying vec3 vGp; varying vec3 vGq;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n\tvGp = position; vGq = ' + (mask ? 'gq' : 'vec3( uv * 2., 1. )') + ';');
    sh.fragmentShader = defs.join('\n') + '\n' + sh.fragmentShader.replace('#include <map_pars_fragment>', '#include <map_pars_fragment>\n' + NOISE + fn).replace('#include <map_fragment>', PAINT);
    if (o.patch) o.patch(sh); };
  return m; }

/* ---------------------------------------------------------------- the strokes */
// [{D, d0 (first dab), i (its index), pts: [u], r}] in painting order
function strokes(L) { const out = [], by = new Map(); L.forEach((d, i) => { const D = WP().def(d.a); if (!D || D.kind !== 'path') return; const key = d.a + '|' + (d.k == null ? 'i' + i : d.k);
    let S = by.get(key); if (!S) { S = {D, d0: d, i, key, pts: [], r: Math.max(.2, d.r || D.r)}; by.set(key, S); out.push(S); } S.pts.push(V3().fromArray(d.u).normalize()); }); return out; }
// the stroke's line: smooth (Catmull-Rom), a point about every `gap` metres
function lineOf(P, R, gap) { const cr = (a, b, c, d, t) => { const t2 = t * t, t3 = t2 * t, f = k => .5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t2 + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t3); return new THREE.Vector3(f('x'), f('y'), f('z')).normalize(); };
  const out = [], n = P.length; for (let i = 0; i < n - 1; i++) { const m = Math.max(1, Math.ceil(P[i].angleTo(P[i + 1]) * R / gap)); for (let k = 0; k < m; k++) out.push(cr(P[Math.max(0, i - 1)], P[i], P[i + 1], P[Math.min(n - 1, i + 2)], k / m)); } out.push(P[n - 1].clone()); return out; }
/* how laid ground lies: along the stroke (its rows follow the road), or, for a patch, a scribble, a loop or a hairpin, one
   straight field turned the way the stroke mostly goes. Returns null (along) or the frame of the field */
function field(Q, R, r, stiff) { const n = Q.length, S = [0]; for (let i = 1; i < n; i++) S.push(S[i - 1] + Q[i].angleTo(Q[i - 1]) * R); const c = V3(); Q.forEach(q => c.add(q)); if (c.lengthSq() < 1e-6) return null; c.normalize();
  let bad = S[n - 1] < 2.2 * r, far = 0; Q.forEach(q => { far = Math.max(far, c.angleTo(q) * R); }); if (far > R * .9) return null;
  const tan = i => V3().subVectors(Q[Math.min(n - 1, i + 1)], Q[Math.max(0, i - 1)]).normalize(), st = Math.max(1, Math.floor(n / 400));
  for (let i = 0; i < n && !bad; i += st) { let j = i; while (j < n - 1 && S[j] - S[i] < r) j++; if (S[j] - S[i] >= r * .9 && tan(i).dot(tan(j)) < (stiff ? .72 : .45)) bad = true; for (j = i + 1; j < n && !bad; j += st) if (S[j] - S[i] > 3.6 * r && Q[i].distanceTo(Q[j]) * R < 1.9 * r) bad = true; }
  if (!bad) return null; let t1 = V3().subVectors(Q[n - 1], Q[0]); if (n < 2 || t1.length() * R < r) t1 = new THREE.Vector3(Math.abs(c.y) < .9 ? 0 : 1, Math.abs(c.y) < .9 ? 1 : 0, 0); t1.addScaledVector(c, -t1.dot(c)); if (t1.lengthSq() < 1e-9) t1.set(.3, .5, .8).addScaledVector(c, -c.dot(t1)); t1.normalize(); return {c, t2: t1, t1: V3().crossVectors(c, t1)}; }

/* ---------------------------------------------------------------- the mesh
   A piece of one grid that covers the planet (cube faces, equal angles), so every stroke shares the same spots and their
   heights (kept per world) and there is no ribbon that folds over itself in a bend. gq = (across, along, metres inside) */
const T4 = Math.PI / 4;
function grid(w, n) { const key = n + '|' + (w.cvN || 0) + '|' + (w.dkN || 0) + '|' + (w._dkTo != null && w.dkG ? w.dkG.filter(g => g.di <= w._dkTo).length : ''), G = w._gpGrid = w._gpGrid || new Map(); let g = G.get(key); if (!g) { if (G.size > 12) G.clear(); G.set(key, g = {n, u: new Map(), h: new Map()}); } return g; }
function mesh(w, S, order) { const R = w.R, r = S.r, K = kindOf(S.D.tex), d0 = S.d0, out = r + edgeOf(K, r, d0.e) * (K.soil ? 2.4 : 1.7) + .1, step = Math.max(r < .8 ? .28 : .42, r / 45), n = Math.max(8, Math.round(R * Math.PI / 2 / step)), G = grid(w, n), N1 = n + 1;
  const pts = S.pts.filter((u, i) => !i || u.angleTo(S.pts[i - 1]) * R > .05), Q = pts.length > 1 ? lineOf(pts, R, Math.max(.4, r * .25)) : pts, F = laid(S.D.tex) ? field(Q, R, r, K.cols) : null, near = new Map(); let along = 0;
  const vert = (f, i, j) => { const id = (f * N1 + i) * N1 + j; let u = G.u.get(id); if (!u) { const [a, b, c, s] = FACE[f], v = [0, 0, 0]; v[a] = s; v[b] = Math.tan((i / n * 2 - 1) * T4); v[c] = Math.tan((j / n * 2 - 1) * T4); u = new THREE.Vector3(v[0], v[1], v[2]).normalize(); G.u.set(id, u); } return [id, u]; };
  const seg = Math.max(1, Q.length - 1), A = V3(), B = V3();
  for (let q = 0; q < seg; q++) { const a = Q[q], b = Q[Math.min(Q.length - 1, q + 1)], ab = B.subVectors(b, a).clone(), len = ab.length() * R, ll = ab.lengthSq(), m = V3().addVectors(a, b).normalize(), side = V3().crossVectors(m, ab), W = Math.ceil((out + len / 2) / (R * T4 * 2 / n * .68)) + 1; if (ll > 1e-14) side.normalize();
    for (let f = 0; f < 6; f++) { const [x, y, z, s] = FACE[f], M = [m.x, m.y, m.z], d = M[x] * s; if (d < .35) continue; const ci = (Math.atan(M[y] / d) / T4 + 1) / 2 * n, cj = (Math.atan(M[z] / d) / T4 + 1) / 2 * n;
      for (let i = Math.max(0, Math.floor(ci - W)); i <= Math.min(n, ci + W); i++) for (let j = Math.max(0, Math.floor(cj - W)); j <= Math.min(n, cj + W); j++) { const [id, u] = vert(f, i, j); A.subVectors(u, a); const t0 = ll > 1e-14 ? A.dot(ab) / ll : 0, t = Math.max(0, Math.min(1, t0)), dd = A.addScaledVector(ab, -t).length() * R; if (dd > out + step * 2) continue; const o = near.get(id); if (o && o.d <= dd) continue;
        const te = q === 0 && t0 < 0 || q === seg - 1 && t0 > 1 ? t0 : t; near.set(id, {d: dd, off: V3().subVectors(u, a).dot(side) * R, s: along + te * len, f, i, j, u}); } }
    along += len; }
  const ix = new Map(), pos = [], gq = [], idx = [], add = (id, o) => { let k = ix.get(id); if (k === undefined) { let h = G.h.get(id); if (h === undefined) { h = w.terrOn ? w.hU(o.u) : 0; G.h.set(id, h); } const L = R + h + .03; k = pos.length / 3; ix.set(id, k); pos.push(o.u.x * L, o.u.y * L, o.u.z * L); let x = o.off, y = o.s; if (F) { const l = Math.max(1e-6, Math.sqrt(Math.max(0, 1 - o.u.dot(F.c) ** 2))), an = Math.atan2(l, o.u.dot(F.c)) * R / l; x = o.u.dot(F.t1) * an; y = o.u.dot(F.t2) * an; } gq.push(x, y, r - o.d); } return k; };
  for (const [id, o] of near) { if (o.i >= n || o.j >= n) continue; const I = [id, id + N1, id + N1 + 1, id + 1], C = I.map(k => near.get(k)); if (C.some(c => !c) || C.every(c => c.d > out)) continue; const k = I.map((x, q) => add(x, C[q])); if (FACE[o.f][3] > 0) idx.push(k[0], k[1], k[2], k[0], k[2], k[3]); else idx.push(k[0], k[2], k[1], k[0], k[3], k[2]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('gq', new THREE.Float32BufferAttribute(gq, 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
  const mk = ['wpp', S.D.tex, r, d0.s, d0.e, d0.w].join('_'), mat = w.mats[mk] || (w.mats[mk] = material(w, S.D.tex, {s: d0.s, e: d0.e, w: d0.w, r})), o = new THREE.Mesh(g, mat); o.userData.wpPath = true; o.renderOrder = -7.5 + Math.min(.45, order * 1e-4); return o; }

/* What grows and lies along the edge: tufts of the planet's own grass (where it has any) and small stones, on the outer side of
   the fading edge, a few leaning in; never on another stroke. One instanced mesh of each, kept in w.cover like all ground
   cover (craters and the eraser take it). Dab key n = how much of it (%, 100 = that ground's own) */
const GRASSY = {meadow: 1, dusk: .8, crystal: .6, desert: .35}, EDGE = {tar: [.7, .3], boardwalk: [1.2, 0], sand: [.5, .25], red_sand: [.25, .4], snow: [.15, .15], leaves: [.5, 3.2], gravel: [.8, .9], rocky: [.8, 1.1], stony_dirt: [.8, .8], river_cobble: [.9, .8]};
function edging(w, ST, L0) { (w._gpE || []).forEach(c => { w.root.remove(c.im); const i = w.cover.indexOf(c); if (i >= 0) w.cover.splice(i, 1); c.im.geometry.dispose(); const g = w.geos.indexOf(c.im.geometry); if (g >= 0) w.geos.splice(g, 1); }); w._gpE = []; if (!ST.length || !w.cover) return;
  const R = w.R, C = 3, at = new Map(), key = (x, y, z) => x + ',' + y + ',' + z, T = [], B = []; let room = 6000;
  const gone = []; L0.forEach((d, i) => { if (d.a === 'erase') gone.push([V3().fromArray(d.u).normalize(), (d.r || 4) / R, i]); });   // what the eraser took stays gone
  const L = ST.map(S => { const P = S.pts.filter((u, i) => !i || u.angleTo(S.pts[i - 1]) * R > .05), Q = P.length > 1 ? lineOf(P, R, Math.max(.6, S.r * .4)) : P; Q.forEach((u, k) => { if (k % 2 && k < Q.length - 1) return; const m = Math.ceil(S.r / C), x = Math.floor(u.x * R / C), y = Math.floor(u.y * R / C), z = Math.floor(u.z * R / C); if (m > 6) { (at.get('*') || at.set('*', []).get('*')).push([u, S]); return; }
      for (let a = -m; a <= m; a++) for (let b = -m; b <= m; b++) for (let c = -m; c <= m; c++) { const q = key(x + a, y + b, z + c); (at.get(q) || at.set(q, []).get(q)).push([u, S]); } }); return Q; });
  const free = (u, S) => { for (const l of [at.get(key(Math.floor(u.x * R / C), Math.floor(u.y * R / C), Math.floor(u.z * R / C))), at.get('*')]) if (l) for (const [q, o] of l) { if (q.distanceTo(u) * R < (o === S ? o.r * .9 : o.r * 1.05)) return false; } return true; };
  const grassy = GRASSY[w.lookName] || 0;
  ST.forEach((S, n) => { const K = kindOf(S.D.tex), d = S.d0, pct = d.n == null ? 1 : Math.max(0, d.n) / 100; if (!pct) return; const [tg, ts] = EDGE[S.D.tex] || (K.soil ? [1.1, .5] : [.8, .4]), q = WP().rng((d.z || 1) + 77), Q = L[n], r = S.r, eW = Math.max(.12, Math.min(2.6, K.edge * r));
    const put = (u, gr) => { const list = gr ? T : B; if (list.length >= room || !free(u, S) || gone.some(g => g[2] > S.i && g[0].distanceTo(u) < g[1])) return; w._dkTo = S.i; const no = w.terrOn && w.steepU && w.steepU(u, .4) || w.wetU(u); if (!no) list.push({u, i: S.i, sc: .55 + q() * .7, yaw: q() * 6.283, j: q(), S}); w._dkTo = null; };
    const spot = (c, dir) => { for (const [den, gr] of [[tg * grassy, 1], [ts, 0]]) { let m = den * pct; while (m > 0) { if (q() < m) { const o = r + (gr ? -.1 + q() * q() * 1.5 : -.5 + q() * (S.D.tex === 'leaves' ? 2.2 : 1.6)) * eW, a = q() * .8 - .4, sd = V3().crossVectors(c, dir).normalize(), u = c.clone().addScaledVector(sd, o / R).addScaledVector(dir, a / R).normalize(), bunch = gr && q() < .4 ? 3 : 1; for (let k = 0; k < bunch; k++) put(k ? u.clone().add(new THREE.Vector3(q() - .5, q() - .5, q() - .5).multiplyScalar(.5 / R)).normalize() : u, gr); } m--; } } };
    if (Q.length < 2) { const c = Q[0], t1 = new THREE.Vector3(Math.abs(c.y) < .9 ? 0 : 1, Math.abs(c.y) < .9 ? 1 : 0, 0).cross(c).normalize(), t2 = V3().crossVectors(c, t1), m = Math.ceil(r * 6.283 / .8); for (let k = 0; k < m; k++) { const a = k / m * 6.283; spot(c, t1.clone().multiplyScalar(Math.cos(a)).addScaledVector(t2, Math.sin(a))); } }
    else { let acc = 0; for (let k = 0; k < Q.length; k++) { const a = Q[Math.max(0, k - 1)], b = Q[Math.min(Q.length - 1, k + 1)], dir = V3().subVectors(b, a).normalize(); acc += k ? Q[k].distanceTo(Q[k - 1]) * R : 0; while (acc >= .8 || !k) { acc = k ? acc - .8 : 0; spot(Q[k], dir); spot(Q[k], dir.clone().negate()); if (!k) break; } } } });
  const o = new THREE.Object3D(), col = new THREE.Color(), make = (A, geo, per, cols, set) => { if (!A.length) { geo.dispose(); return; } const mk = 'wppEdge', mat = w.mats[mk] || (w.mats[mk] = w.nbMat(new THREE.MeshToonMaterial({color: 0xffffff, gradientMap: w.grad}))), im = new THREE.InstancedMesh(geo, mat, A.length * per), us = new Float32Array(A.length * per * 3); w.geos.push(geo); let j = 0;
    for (const p of A) for (let b = 0; b < per; b++) { set(p, b); o.updateMatrix(); im.setMatrixAt(j, o.matrix); cols(p, b); im.setColorAt(j, col); us.set([p.u.x, p.u.y, p.u.z], j * 3); j++; }
    im.instanceMatrix.needsUpdate = im.instanceColor.needsUpdate = true; im.computeBoundingSphere && im.computeBoundingSphere(); im.frustumCulled = false; w.root.add(im); const c = {im, us, keep: im.instanceMatrix.array.slice(), hid: new Uint16Array(im.count), wp: true}; w.cover.push(c); w._gpE.push(c); };
  const G = w.pal.grass, blade = new THREE.ConeGeometry(.035, .34, 3); blade.translate(0, .15, 0);
  make(T, blade, 4, (p, b) => col.set(G[(p.j * 7 + b & 1) % G.length]).offsetHSL(0, 0, (p.j - .5) * .08), (p, b) => { w._dkTo = p.i; w.orient(o, p.u, 0, p.yaw + b * 1.7); w._dkTo = null; o.translateX(.045 * (b ? 1 : 0)); o.rotateZ(-(b ? .28 + p.j * .25 : .05)); o.scale.set(p.sc, p.sc * (b ? .75 : 1.1), p.sc); });
  // fallen leaves: real little leaves, flat on the ground, past the edge of the painted ones
  const F = B.filter(p => p.S.D.tex === 'leaves'), leaf = new THREE.BufferGeometry(); leaf.setAttribute('position', new THREE.Float32BufferAttribute([0, .02, -.1, .05, .012, 0, 0, .004, .01, -.05, .02, 0, 0, .03, .1], 3)); leaf.setIndex([0, 2, 1, 0, 3, 2, 3, 4, 2, 2, 4, 1]); leaf.computeVertexNormals();
  make(F, leaf, 2, (p, b) => col.set(['#b5762c', '#c98a35', '#9c5524', '#a86a2a', '#c4682c'][(p.j * 53 + b * 2 | 0) % 5]).offsetHSL(0, 0, (p.j - .5) * .1), (p, b) => { w._dkTo = p.i; w.orient(o, p.u, .012, p.yaw + b * 2.3); w._dkTo = null; if (b) { o.translateX(.16 + p.j * .2); o.translateZ(p.j * .3 - .15); } const k = p.sc * (.75 + ((p.j * 7 + b * .4) % 1) * .6); o.scale.set(k, k, k); });
  make(B.filter(p => p.S.D.tex !== 'leaves'), new THREE.DodecahedronGeometry(.075, 0), 1, p => { if (p.S.D.tex === 'boardwalk' || p.S.D.tex === 'tar') col.set(w.pal.rock[0]); else col.set((WP().PATHS.find(q => q[0] === p.S.D.tex) || [])[3] || w.pal.rock[0]).multiplyScalar(.74); col.offsetHSL(0, 0, (p.j - .5) * .12); }, p => { w._dkTo = p.i; w.orient(o, p.u, .01, p.yaw); w._dkTo = null; const k = p.sc * (.7 + p.j * p.j * 1.5); o.scale.set(k * 1.25, k * .65, k); }); }

// (re)build every painted path of this world from the dab list L (unchanged strokes keep their mesh); clear = also take out what the generator put under them
function paths(w, L, clear) { const old = w._gpM || new Map(), now = new Map(), ST = strokes(L); w._wpPaths = [];
  ST.forEach((S, n) => { const d = S.d0; if (clear) L.forEach((x, i) => { if (x.a === d.a && x.k === d.k && (x.k != null || i === S.i)) WP().erase(w, V3().fromArray(x.u).normalize(), S.r * .92, true, i); });
    const e = S.pts[S.pts.length - 1]; let sum = 0; S.pts.forEach((p, i) => { sum += (i + 1) * (p.x + 2 * p.y + 3 * p.z); }); const sig = [S.key, S.i, S.pts.length, sum.toFixed(5), e.x, S.r, d.s, d.e, d.w, w.dkN || 0, w.cvN || 0].join('|');
    let m = old.get(sig); if (m) { old.delete(sig); m.renderOrder = -7.5 + Math.min(.45, n * 1e-4); } else { w._dkTo = S.i; try { m = mesh(w, S, n); } finally { w._dkTo = null; } w.geos.push(m.geometry); w.root.add(m); } now.set(sig, m); w._wpPaths.push(m); });
  old.forEach(m => { w.root.remove(m); m.geometry.dispose(); const i = w.geos.indexOf(m.geometry); if (i >= 0) w.geos.splice(i, 1); }); w._gpM = now; clearTimeout(w._gpT); if (clear) edging(w, ST, L); else w._gpT = setTimeout(() => { if (w.root.parent) edging(w, ST, L); }, 180); }   // while the brush is down the edges wait
return {KIND, paths, material, strokes, laid};
})();
if (typeof window !== 'undefined') window.GroundPaint = GroundPaint;

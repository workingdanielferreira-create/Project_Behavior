'use strict';
/* Growth 3D (Mr D 2026-12-27): "look for a couple of moss and vines texture painters too ... the art of a great texture paint
   is the art of making it impossible to tell that it's a painted texture."

   The Asset painter's moss and vines (group Moss & vines), shared by World Studio 3D and the game. Load it after
   js/world3d.js, js/cave3d.js and js/cover3d.js (it adds to js/worldpaint.js through PAINT_EXTRA and patches World3D.World).

   Both grow over EVERYTHING the brush touches: the ground, rocks, tree trunks, walls, roofs, covers. Nothing repeats:
   - Moss = a coat. The very triangles under the brush are copied, cut fine and lifted a few centimetres into cushions, so it
     lies on every bump. The picture (a carpet composed of real scanned moss) is laid on without tiling: the shader cuts it
     into hexagons, each turned and shifted by its own random amount, and joins them where the moss is deep (Mikkelsen 2022
     "Practical real-time hex-tiling"), from three sides, in planet space, so ground and rock share one unbroken coat.
     Its edge ends cushion by cushion, frayed along the moss's own fronds.
     On it stand real little plants (TUFTS below): they, not the picture, are what is seen near by.
   - Vines = plants. Stems walk over the surface step by step: they wander, branch, climb what they meet, go over edges and
     hang down where the surface ends. Leaves (scans of real ones) sit along them, each with its own size, turn, fold and tint.
   What grows on a breakable thing is a child of that thing's mesh: it fades, breaks, falls and regrows with it.

   Data: {a: 'moss:fern', u, r (brush radius m), s (size %), n (density %), h (vines: how high they climb, m), z, k} and, painted
   on a thing instead of the ground: l (height over the planet radius, m), y / e (which way that surface faces, rad).
   Art: v3/assets/env/growth_*.jpg / .png, made from CC0 scans (v3/assets/env/CREDITS.md, v3/tools/growth_textures.py). */
const Growth3D = (function () {
const W3 = typeof World3D !== 'undefined' ? World3D : null, P = W3 && W3.World.prototype, WP = () => typeof WorldPaint !== 'undefined' ? WorldPaint : null;
const V3 = (x, y, z) => new THREE.Vector3(x || 0, y || 0, z || 0), G = 'Moss & vines', cl = (v, a, b) => v < a ? a : v > b ? b : v, ss = k => k * k * (3 - 2 * k);
const ASSETS = [
  {id: 'moss:fern', label: 'Forest moss', grow: 'moss', pic: 'fern', tile: 3.3, r: 2.5, mean: [.30, .36, .13], dome: [2.1, .5, .34, .06], puff: .85, cell: .8, note: 'Deep green fern moss, the carpet of an old forest.'},
  {id: 'moss:cushion', label: 'Cushion moss', grow: 'moss', pic: 'cushion', tile: 1.7, r: 2.5, mean: [.36, .37, .13], dome: [4.2, .95, .3, .11], puff: .92, cell: 1.75, note: 'Soft golden-green cushions with little fruit stalks.'},
  {id: 'moss:star', label: 'Star moss', grow: 'moss', pic: 'star', tile: 1.6, r: 2.5, mean: [.30, .37, .15], dome: [2.8, .75, .36, .09], puff: 1.4, cell: 1.7, note: 'Leafy green rosettes, for damp and shady spots.'},
  {id: 'vine:ivy', label: 'Ivy', grow: 'vine', r: 2, h: 6, note: 'Evergreen climber: creeps over the ground and up whatever it meets.'},
  {id: 'vine:autumn', label: 'Autumn creeper', grow: 'vine', r: 2, h: 6, note: 'Boston ivy turning: red, orange and the last green leaves, in patches as on a real wall.'},
  {id: 'vine:wisteria', label: 'Wisteria', grow: 'vine', r: 2, h: 7, note: 'Feathery leaves and long violet flowers that hang from walls, rocks and branches.'}]
  .map(o => Object.assign({group: G, kind: 'growth', n: 100}, o, {note: o.note + (o.grow === 'moss' ? ' Coats the ground and everything on it: point at a rock, a trunk or a wall to paint it there.' : ' Paint at the foot of a wall, a rock or a tree and it climbs; or point at the wall itself.')}));
if (typeof window !== 'undefined') (window.PAINT_EXTRA = window.PAINT_EXTRA || []).push(...ASSETS);
const BY = Object.fromEntries(ASSETS.map(a => [a.id, a])), is = d => !!BY[d.a], isErase = d => d.a === 'erase';
const dabsOf = (w, L) => L || (WP() ? WP().dabsOf(w.cfg, w.planetNo) : []);
const rng = z => WP().rng(z), unit = d => V3(d.u[0], d.u[1], d.u[2]).normalize();
// smooth 3D noise, 0..1
const hs = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
function noise(x, y, z) { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), a = ss(x - i), b = ss(y - j), c = ss(z - k), L = (p, q, t) => p + (q - p) * t;
  return L(L(L(hs(i, j, k), hs(i + 1, j, k), a), L(hs(i, j + 1, k), hs(i + 1, j + 1, k), a), b), L(L(hs(i, j, k + 1), hs(i + 1, j, k + 1), a), L(hs(i, j + 1, k + 1), hs(i + 1, j + 1, k + 1), a), b), c); }

/* ---------------------------------------------------------------- the pictures */
const TEX = {}, BASES = (typeof location !== 'undefined' && /\/tools\/[^/]*$/.test(location.pathname)) ? ['../assets/env/', 'assets/env/'] : ['assets/env/', '../assets/env/', 'v3/assets/env/'];
const read = url => new Promise(res => { try { const x = new XMLHttpRequest(); x.open('GET', url); x.responseType = 'arraybuffer'; x.onload = () => res((x.status === 0 || x.status === 200) && x.response && x.response.byteLength > 100 ? x.response : null); x.onerror = () => res(null); x.send(); } catch (e) { res(null); } });
const FILE = {fern: 'growth_moss_fern.jpg', cushion: 'growth_moss_cushion.jpg', star: 'growth_moss_star.jpg', vines: 'growth_vines.png'};
function tex(k, cb) { let T = TEX[k]; if (!T || T.failed && cb) {
    const keep = T && T.tex, tile = !/vines/.test(k); T = TEX[k] = {tex: keep || new THREE.Texture(), img: null, wait: [], failed: false}; const t = T.tex;
    if (!keep) { const c = document.createElement('canvas'); c.width = c.height = 4; const x = c.getContext('2d'); if (tile) { x.fillStyle = '#4d5a24'; x.fillRect(0, 0, 4, 4); } t.image = c; t.needsUpdate = true; t.anisotropy = 8; if (tile) t.wrapS = t.wrapT = THREE.RepeatWrapping; }
    const done = ok => { T.failed = !ok; T.wait.splice(0).forEach(f => { try { f(ok); } catch (e) {} }); };
    (async () => { let buf = null; for (const b of BASES) { buf = await read(b + FILE[k]); if (buf) break; }
      if (!buf && typeof EnvKits !== 'undefined' && EnvKits.source) try { buf = await EnvKits.source(FILE[k]); } catch (e) {}
      if (!buf) return done(false); const im = new Image(); im.onload = () => { T.img = im; t.image = im; t.needsUpdate = true; done(true); }; im.onerror = () => done(false);
      im.src = URL.createObjectURL(new Blob([buf], {type: /png$/.test(FILE[k]) ? 'image/png' : 'image/jpeg'})); })(); }
  if (cb) { if (T.img) cb(true); else T.wait.push(cb); } return T.tex; }

/* ---------------------------------------------------------------- the materials */
const CLOCK = {value: 0};
if (typeof requestAnimationFrame !== 'undefined') { const tick = t => { CLOCK.value = t / 1000; requestAnimationFrame(tick); }; requestAnimationFrame(tick); }
const TONE = {fern: 0xb4d2a4, cushion: 0xd2d49c, star: 0xb0d0a6, leaf: 0xd8d0ac};   // the planet's lights are bright and cool: warmed back so the scans keep their own greens
const GSOFT = '.25';
const MOSS_HEAD = `
varying vec3 vGp, vGn; varying float vGc; uniform float gTile; uniform vec3 gMean, gDark, gTip, gDry; uniform vec4 gDome; uniform float gR; varying float vGh; varying vec3 vGg; float gMossH = 0.0;
vec2 gHash( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * vec3( .1031, .1030, .0973 ) ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.xx + q.yz ) * q.zy ); }
float gH3( vec3 p ) { p = fract( p * .1031 ); p += dot( p, p.zyx + 31.32 ); return fract( ( p.x + p.y ) * p.z ); }
float gNoise( vec3 x ) { vec3 i = floor( x ), f = fract( x ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( mix( gH3( i ), gH3( i + vec3( 1, 0, 0 ) ), f.x ), mix( gH3( i + vec3( 0, 1, 0 ) ), gH3( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
              mix( mix( gH3( i + vec3( 0, 0, 1 ) ), gH3( i + vec3( 1, 0, 1 ) ), f.x ), mix( gH3( i + vec3( 0, 1, 1 ) ), gH3( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z ); }
// cushions: x = 1 in the middle of one down to 0 in the crease between two, y = that cushion's own dice
vec2 gCush( vec3 p ) { vec3 i = floor( p ), f = fract( p ); float a = 9.0, b = 9.0, id = 0.0;
  for ( int x = -1; x < 2; x++ ) for ( int y = -1; y < 2; y++ ) for ( int z = -1; z < 2; z++ ) { vec3 o = vec3( x, y, z ), c = i + o; vec3 d = o + .15 + .7 * vec3( gH3( c ), gH3( c + 17.0 ), gH3( c + 31.0 ) ) - f; float l = dot( d, d ); if ( l < a ) { b = a; a = l; id = gH3( c + 53.0 ); } else if ( l < b ) b = l; }
  return vec2( smoothstep( 0.0, .55, sqrt( b ) - sqrt( a ) ), id ); }
// one hexagon's own piece of the carpet: turned and shifted by its random amount
vec3 gPiece( vec2 st, vec2 v, vec2 dx, vec2 dy ) { vec2 r = gHash( v + 7.3 ); float a = r.x * 6.2832; mat2 m = mat2( cos( a ), -sin( a ), sin( a ), cos( a ) );
  return texture2DGradEXT( map, m * st + r * 17.0, m * dx, m * dy ).rgb; }
vec4 gHex( vec2 st, vec2 dx, vec2 dy ) { vec2 k = mat2( 1.0, 0.0, -0.57735027, 1.15470054 ) * st * 2.6; vec2 b = floor( k ); vec3 t = vec3( fract( k ), 0.0 ); t.z = 1.0 - t.x - t.y;
  float s = step( 0.0, -t.z ), s2 = 2.0 * s - 1.0; vec3 w = vec3( -t.z * s2, s - t.y * s2, s - t.x * s2 );
  vec3 c1 = gPiece( st, b + s, dx, dy ), c2 = gPiece( st, b + vec2( s, 1.0 - s ), dx, dy ), c3 = gPiece( st, b + vec2( 1.0 - s, s ), dx, dy );
  vec3 L = vec3( dot( c1, vec3( .333 ) ), dot( c2, vec3( .333 ) ), dot( c3, vec3( .333 ) ) );   // light = high: the taller frond lies on top
  w = pow( w, vec3( 3.0 ) ) * pow( L + .06, vec3( 1.6 ) ); w = pow( w, vec3( 1.6 ) ); w /= w.x + w.y + w.z; return vec4( c1 * w.x + c2 * w.y + c3 * w.z, dot( L, w ) ); }
`;
// the game's own shade steps, melted into each other: hard ones would draw patches over something this soft
function softGrad(w) { if (w.mats.gw_grad) return w.mats.gw_grad; const im = w.grad && w.grad.image, n = im ? im.width : 3, k = im ? im.data.length / n : 1, v = i => im ? im.data[Math.max(0, Math.min(n - 1, i)) * k] : [110, 180, 255][Math.max(0, Math.min(2, i))], N = 64, d = new Uint8Array(N * 4);
  for (let i = 0; i < N; i++) { const x = (i + .5) / N * n - .5, a = Math.floor(x), l = v(a) + (v(a + 1) - v(a)) * (x - a); d.set([l, l, l, 255], i * 4); }
  const t = new THREE.DataTexture(d, N, 1, THREE.RGBAFormat); t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true; return (w.mats.gw_grad = t); }
function mossMat(w, D, s, layer) { const key = 'gw_' + D.id + '_' + s + '_' + layer; if (w.mats[key]) return w.mats[key]; const U = {value: Math.max(.05, D.tile * s / 100)};
  const m = w.nbMat(new THREE.MeshToonMaterial({color: TONE[D.pic], map: tex(D.pic), gradientMap: softGrad(w), alphaToCoverage: true, polygonOffset: true, polygonOffsetFactor: -.6 - layer * .4, polygonOffsetUnits: -2 - layer * 2}));
  m.extensions = {derivatives: true, shaderTextureLOD: true}; m.customProgramCacheKey = () => 'pbMoss';
  m.onBeforeCompile = sh => { sh.uniforms.gTile = U; sh.uniforms.gHard = {value: w.grad}; sh.uniforms.gR = {value: w.R}; sh.uniforms.gMean = {value: V3(...D.mean)}; { const K = TUFT[D.pic]; sh.uniforms.gDark = {value: V3(...K.dark)}; sh.uniforms.gTip = {value: V3(...K.tip)}; sh.uniforms.gDry = {value: V3(...K.dry)}; } sh.uniforms.gDome = {value: new THREE.Vector4(...D.dome)};
    sh.vertexShader = 'attribute vec3 gp, gn;\nattribute float gc;\nvarying vec3 vGp, vGn;\nvarying float vGc;\nattribute float gh;\nattribute vec3 gg;\nvarying float vGh;\nvarying vec3 vGg;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvGp = gp; vGn = gn; vGc = gc; vGh = gh; vGg = gg;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <gradientmap_pars_fragment>', `uniform sampler2D gradientMap, gHard; float gMk = 1.0;   // where the coat ends it is shaded in the ground's own hard steps, so nothing shows where one becomes the other
      vec3 getGradientIrradiance( vec3 normal, vec3 lightDirection ) { vec2 q = vec2( dot( normal, lightDirection ) * .5 + .5, 0.0 ); return mix( texture2D( gHard, q ).rgb, texture2D( gradientMap, q ).rgb, gMk * GSOFT ); }`.replace('GSOFT', GSOFT)).replace('#include <map_pars_fragment>', '#include <map_pars_fragment>\n' + MOSS_HEAD).replace('#include <map_fragment>', `
      { vec3 q = vGp / gTile, dx = dFdx( q ), dy = dFdy( q ), fn = normalize( cross( dx, dy ) ), an = pow( abs( normalize( fn * sign( dot( fn, vGn ) ) * 1.6 + normalize( vGn ) ) ), vec3( 5.0 ) ); an /= an.x + an.y + an.z; vec4 c = vec4( 0.0 ); float sum = 0.0;
        if ( an.x > .1 ) { vec4 t = gHex( q.yz + 3.1, dx.yz, dy.yz ); float k = an.x * ( t.a + .05 ); c += t * k; sum += k; }
        if ( an.y > .1 ) { vec4 t = gHex( q.zx + 9.7, dx.zx, dy.zx ); float k = an.y * ( t.a + .05 ); c += t * k; sum += k; }
        if ( an.z > .1 ) { vec4 t = gHex( q.xy + 5.3, dx.xy, dy.xy ); float k = an.z * ( t.a + .05 ); c += t * k; sum += k; }
        c /= sum;
        float n1 = gNoise( vGp * .9 ), n2 = gNoise( vGp * 3.1 + 11.0 ), n3 = gNoise( vGp * 8.0 + 5.0 ); vec3 wp = vGp + .5 / gDome.x * ( vec3( gNoise( vGp * 1.7 ), gNoise( vGp * 1.7 + 19.0 ), gNoise( vGp * 1.7 + 37.0 ) ) * 2.4 - 1.2 ) + vec3( n1 ) * .6; vec2 cu = gCush( wp * gDome.x ), cb = gCush( wp * gDome.x * .43 + 9.0 ); float pt = smoothstep( .48, .75, gNoise( vGp * .7 + 23.0 ) ) * ( 1.0 - .6 * step( .7, gDome.y ) ); cu = vec2( mix( cu.x, cb.x, pt ), mix( cu.y * cu.x + .5 * ( 1.0 - cu.x ), cb.y * cb.x + .5 * ( 1.0 - cb.x ), pt ) );
        // the coat's own edge is ragged; the tufts that stand on it and beyond it are what is seen of the rim
        float e = vGc + ( n2 * .5 + n3 * .3 + gNoise( vGp * 19.0 ) * .2 - .5 ) * ( vGg.x < 0.0 ? .75 : .3 ) * ( 1.0 - smoothstep( .45, .82, vGc ) ) - .06; if ( vGg.x < 0.0 ) e -= .17 * ( 1.0 - smoothstep( .4, .7, abs( dot( normalize( vGn ), normalize( vGp ) ) ) ) );
        e += ( c.a - .33 ) * .25; float ea = clamp( ( e - .36 ) / max( fwidth( e ), .0001 ) + .5, 0.0, 1.0 ); if ( ea < .1 ) discard; diffuseColor.a = ea;   // a soft edge: the screen's own smoothing takes the share of the pixel
        // old and young, damp and dry patches; the rim is thinner, darker and browner, and lies in its own shade
        float a = gNoise( vGp * .23 + 40.0 ), b = gNoise( vGp * .61 + 70.0 ); vec3 col = c.rgb;
        col *= mix( vec3( .78, .92, .86 ), vec3( 1.22, 1.08, .88 ), smoothstep( .25, .75, a * .65 + b * .35 ) ); col = mix( col, col.ggg * vec3( 1.02, .84, .5 ), smoothstep( .66, .9, b ) * .4 );
        col = mix( col, gMean * dot( col, vec3( .3, .59, .11 ) ) / dot( gMean, vec3( .3, .59, .11 ) ), .35 ); { float k = c.a / dot( gMean, vec3( .333 ) ); float dry = smoothstep( .5, .7, gNoise( vGp * .55 + 40.0 ) * .75 + gNoise( vGp * 2.2 + 140.0 ) * .25 ); col = mix( gDark, mix( gTip, gDry, dry * .8 ), .34 + .18 * smoothstep( .75, .9, k ) + .2 * smoothstep( 1.2, 1.35, k ) ) * ( .8 + .18 * smoothstep( .3, .38, vGh ) + .16 * smoothstep( .62, .7, vGh ) ) * mix( .84, 1.0, smoothstep( 12.0, 28.0, vViewPosition.z ) ); }   // the tufts' own green, half way up   // calm the photo down to the game's flat shades
        col *= mix( vec3( .5, .6, .56 ), vec3( 1.0 ), mix( 1.0, cu.x, gDome.y * ( .45 + .55 * gNoise( vGp * 1.1 + 61.0 ) ) ) ) * ( 1.0 + ( cu.y - .5 ) * gDome.z );    // creases dark, crowns light
         gMossH = cu.x;   // near by it is the shade between the tufts
        diffuseColor.rgb *= col * 1.12;
        if ( vGg.x >= 0.0 ) { gMk = smoothstep( .32, .48, e + ( c.a - .33 ) * .6 + ( gNoise( vGp * 42.0 ) - .5 ) * .08 ); if ( gMk < .5 ) discard; gMk = 1.0; } }`)
      // the light catches every frond, not the stone's flat faces: the picture's height bends the normal, so the toon shade breaks up along the leaves
      .replace('#include <normal_fragment_maps>', `{ vec3 vp = - vViewPosition, sx = dFdx( vp ), sy = dFdy( vp ), r1 = cross( sy, normal ), r2 = cross( normal, sx ); float det = dot( sx, r1 ), far = 1.0 - smoothstep( 14.0, 40.0, vViewPosition.z ), hh = gMossH * gDome.w + gNoise( vGp * 6.5 + 3.0 ) * .05 + gNoise( vGp * 15.0 ) * .022;
        vec3 gd = sign( det ) * ( clamp( dFdx( hh ), -.02, .02 ) * r1 + clamp( dFdy( hh ), -.02, .02 ) * r2 ); vec3 nb = normalize( abs( det ) * normal - gd ); normal = normalize( mix( normal, nb, gMk * mix( .68, .78, smoothstep( .3, .8, dot( normalize( vGn ), normalize( vGp ) ) ) ) * far * ( 1.0 - smoothstep( .03, .12, length( fwidth( vGp ) ) ) ) ) ); }`); };
  return (w.mats[key] = m); }
// the little plants themselves: drawn as shapes (no photo), dark at the foot and light at the tip, lit as the cushion they stand on
function tuftMat(w, D) { const key = 'gw_t_' + D.pic; if (w.mats[key]) return w.mats[key]; const m = w.nbMat(new THREE.MeshToonMaterial({color: TONE[D.pic], gradientMap: w.grad, vertexColors: true, side: THREE.DoubleSide, alphaToCoverage: true}));
  m.extensions = {derivatives: true}; m.customProgramCacheKey = () => 'pbTuft'; m.onBeforeCompile = sh => {
    sh.vertexShader = 'attribute vec4 gw;\nattribute vec3 ga;\nvarying vec4 vGw;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vGw = gw; { float z = - ( modelViewMatrix * vec4( position, 1.0 ) ).z; transformed = mix( transformed, ga, smoothstep( 28.0, 42.0, z ) ); }   // far off they sink into the coat, which takes over their colour`);
    sh.fragmentShader = 'varying vec4 vGw;\n' + sh.fragmentShader.replace('#include <map_fragment>', `
      if ( vGw.z > .5 ) { float t = vGw.y, k = fract( t * vGw.w + abs( vGw.x ) * .9 ), edge = ( 1.0 - .55 * k ) * ( 1.04 - t * t * t ) - abs( vGw.x ), far = smoothstep( .15, .5, fwidth( t * vGw.w ) );   // a frond: side leaflets along a midrib
        float a = clamp( mix( edge, ( .35 + 1.6 * t * ( 1.0 - t ) + .2 * t ) * ( 1.0 - t * t * t * t ) * 1.1 - abs( vGw.x ), far ) / max( fwidth( vGw.x ), .001 ) + .5, 0.0, 1.0 ); if ( a < .1 ) discard; diffuseColor.a = a; diffuseColor.rgb *= mix( .8 + .35 * k, .95, far ); }`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize( vNormal );'); };
  return (w.mats[key] = m); }
// the ink line of the game round a cushion: the coat's far side, a finger wider
function inkMat(w) { if (w.mats.gw_ink) return w.mats.gw_ink; const m = w.nbMat(new THREE.MeshBasicMaterial({color: w.inkMat && w.inkMat.color ? w.inkMat.color.getHex() : 0x05060a, side: THREE.BackSide})); m.customProgramCacheKey = () => 'pbMossInk';
  m.onBeforeCompile = sh => { sh.vertexShader = 'attribute float gc;\nvarying float vGc;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vGc = gc; { float z = - ( modelViewMatrix * vec4( position, 1.0 ) ).z; transformed += normal * ( .018 + .003 * min( z, 9.0 ) ) * smoothstep( .5, .85, gc ) * ( 1.0 - smoothstep( 10.0, 20.0, z ) ); }`).replace('#include <project_vertex>', `#include <project_vertex>
      { float d = length( mvPosition.xyz ); vec4 q = projectionMatrix * vec4( mvPosition.xyz * ( 1.0 + 5.0 / max( d, .3 ) ), 1.0 ); gl_Position.z = q.z / q.w * gl_Position.w; }`); sh.fragmentShader = 'varying float vGc;\n' + sh.fragmentShader.replace('void main() {', 'void main() { if ( vGc < .62 ) discard;'); };
  return (w.mats.gw_ink = m); }
function cardMat(w, k) { const key = 'gw_' + k; if (w.mats[key]) return w.mats[key];
  const m = w.nbMat(new THREE.MeshToonMaterial({color: TONE.leaf, map: tex(k), gradientMap: w.grad, vertexColors: true, side: THREE.DoubleSide, alphaTest: .42, alphaToCoverage: true}));
  m.customProgramCacheKey = () => 'pbGrowCard' + k; const amp = {value: (w.cfg.kits && w.cfg.kits.wind_pct != null ? w.cfg.kits.wind_pct : 100) / 100};
  m.onBeforeCompile = sh => { sh.uniforms.gT = CLOCK; sh.uniforms.gA = amp;
    sh.vertexShader = 'attribute vec4 gw;\nuniform float gT, gA;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      { float g = sin( gT * .55 + dot( gw.xyz, vec3( .21, .17, .19 ) ) ) * .5 + .7, f = dot( gw.xyz, vec3( 2.1, 3.7, 2.9 ) );   // gusts, and every leaf its own flutter
        transformed += gA * gw.w * g * vec3( sin( gT * 2.1 + f ), .6 * sin( gT * 2.7 + f * 1.7 ), cos( gT * 1.8 + f * 1.3 ) ); }`);
    // scaled-down alpha gets thin: keep the leaves as full far away as near
    sh.fragmentShader = sh.fragmentShader.replace('#include <alphatest_fragment>', '{ vec2 g = fwidth( vUv ) * 1024.0; diffuseColor.a *= 1.0 + clamp( log2( max( g.x, g.y ) ) * .3, 0.0, 1.2 ); float a = clamp( ( diffuseColor.a - .42 ) / max( fwidth( diffuseColor.a ), .0001 ) + .5, 0.0, 1.0 ); if ( a < .1 ) discard; diffuseColor.a = a; }').replace('#include <map_fragment>', '#include <map_fragment>\n{ float l = dot( diffuseColor.rgb, vec3( .3, .59, .11 ) ) + .001, q = l * 4.0, b = ( floor( q ) + smoothstep( .15, .85, fract( q ) ) ) / 4.0 + .06; diffuseColor.rgb *= 1.12 * mix( 1.0, b / l, .7 ); }   // the photo in a few flat tones, like the rest of the art').replace('gl_FragColor = vec4( outgoingLight', 'gl_FragColor = vec4( max( outgoingLight, diffuseColor.rgb * vec3( .42, .46, .42 ) )').replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize( vNormal );   // both sides of a leaf are lit as its place on the plant, never black'); };
  m.extensions = {derivatives: true}; return (w.mats[key] = m); }
function stemMat(w) { return w.mats.gw_stem || (w.mats.gw_stem = w.nbMat(new THREE.MeshToonMaterial({color: 0xffffff, vertexColors: true, gradientMap: w.grad}))); }

/* ---------------------------------------------------------------- the surfaces under the brush
   every triangle (planet space) of the ground, roofs, covers and things within reach of the spheres, in a grid */
const CELL = .8, gk = (x, y, z) => (Math.floor(x / CELL) + 512) * 1048576 + (Math.floor(y / CELL) + 512) * 1024 + Math.floor(z / CELL) + 512;
// tree art cuts leaves out of pictures, and its bark carries the same switch: a mesh whose corners all lie on full picture is wood
const ALPHA = new Map();
function full(o) { const g = o.geometry, uv = g.attributes.uv, t = o.material.map; if (!uv || !t) return true; if (g.userData.gwFull !== undefined) return g.userData.gwFull; const im = t.image; if (!im || !(im.width > 0)) return false;
  let A = ALPHA.get(t); if (!A) { try { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.drawImage(im, 0, 0, 128, 128); A = x.getImageData(0, 0, 128, 128).data; } catch (e) { A = null; } ALPHA.set(t, A); } if (!A) return (g.userData.gwFull = false);
  const q = new THREE.Vector2(), n = uv.count, st = Math.max(1, Math.floor(n / 300)); let bad = 0, all = 0; for (let i = 0; i < n; i += st) { q.fromBufferAttribute(uv, i); t.transformUv(q); const x = Math.min(127, Math.floor((q.x - Math.floor(q.x)) * 128)), y = Math.min(127, Math.floor((q.y - Math.floor(q.y)) * 128)); all++; if (A[(y * 128 + x) * 4 + 3] < 150) bad++; }
  return (g.userData.gwFull = bad < all * .03); }
const solidMesh = o => o.isMesh && !o.isInstancedMesh && !o.userData.growth && o.visible !== false && o.geometry && o.geometry.attributes.position && o.material && !Array.isArray(o.material) && o.material.side !== THREE.BackSide && !o.material.transparent && (!(o.material.alphaTest > 0 || o.material.userData.kitAlpha) || full(o));
// {o: mesh, M: its place in planet space} of everything that can be grown on; things only = the pointer's targets
function sources(w, things) { const out = []; w.root.updateMatrixWorld(true); const inv = w.root.matrixWorld.clone().invert();
  const add = (o, ground, it) => out.push({o, it, ground, M: new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld)});
  if (!things) w.tops().forEach(o => add(o, true));
  const walk = (o, it) => { if (o.visible === false || o.userData.growth) return; if (solidMesh(o)) add(o, false, it); o.children.forEach(c => walk(c, it)); };
  for (const it of w.items) if (!it.dead && it.mesh.visible) walk(it.mesh, it); return out; }
// the art is often marked two-sided though it is a closed body: its faces cancel out and it holds a volume, so its outside is known
function solid(geo) { const U = geo.userData; if (U.gwSolid !== undefined) return U.gwSolid; const p = geo.attributes.position, ix = geo.index, n = ix ? ix.count : p.count, a = V3(), b = V3(), c = V3(), sum = V3(), q = V3(); let area = 0, vol = 0; if (!geo.boundingSphere) geo.computeBoundingSphere(); const o = geo.boundingSphere.center;
  for (let i = 0; i < n; i += 3) { a.fromBufferAttribute(p, ix ? ix.getX(i) : i).sub(o); b.fromBufferAttribute(p, ix ? ix.getX(i + 1) : i + 1).sub(o); c.fromBufferAttribute(p, ix ? ix.getX(i + 2) : i + 2).sub(o); vol += a.dot(q.crossVectors(b, c)) / 6; q.crossVectors(b.sub(a), c.sub(a)); area += q.length(); sum.add(q); }
  return (U.gwSolid = area > 0 && vol > 0 && sum.length() < area * .06); }
class Surf {
  constructor(w, balls) { this.w = w; this.doors = []; { w.root.updateMatrixWorld(true); const inv = w.root.matrixWorld.clone().invert(); for (const it of w.items) if (!it.dead && it.mesh.visible) it.mesh.traverse(o => { if (o.userData.doors) for (const b of o.userData.doors) this.doors.push({b: b.clone().expandByScalar(.05), M: new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld).invert()}); }); }
    this.src = []; this.T = []; this.cell = new Map(); const R = w.R;   // T = triangles {a, b, c, n, s (source), i (first index)}
    const c = V3(), a = V3(), b = V3(), d = V3(), far = balls.reduce((m, q) => Math.max(m, q.r), 0), H = new Map(), key = (x, y, z) => x + ',' + y + ',' + z, g = Math.max(1, far);
    for (const q of balls) { const x = Math.floor(q.p.x / g), y = Math.floor(q.p.y / g), z = Math.floor(q.p.z / g); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) { const K = key(x + i, y + j, z + k); let L = H.get(K); if (!L) H.set(K, L = []); L.push(q); } }
    const near = (p, m) => { const L = H.get(key(Math.floor(p.x / g), Math.floor(p.y / g), Math.floor(p.z / g))); if (!L) return false; for (const q of L) if (q.p.distanceToSquared(p) < (q.r + m) ** 2) return true; return false; };
    for (const s of sources(w)) { const geo = s.o.geometry, pos = geo.attributes.position, ix = geo.index; if (!geo.boundingSphere) geo.computeBoundingSphere(); const sc = s.M.getMaxScaleOnAxis();
      if (!s.ground) { c.copy(geo.boundingSphere.center).applyMatrix4(s.M); const m = geo.boundingSphere.radius * sc; if (!balls.some(q => q.p.distanceToSquared(c) < (q.r + m) ** 2)) continue; }
      const n = ix ? ix.count : pos.count, si = this.src.length; let any = false; s.inv = s.M.clone().invert(); s.flip = s.M.determinant() < 0; s.two = s.o.material.side === THREE.DoubleSide && !solid(geo);
      const V = s.ground ? null : new Float32Array(pos.count * 3); if (V) for (let i = 0; i < pos.count; i++) { a.fromBufferAttribute(pos, i).applyMatrix4(s.M); V[i * 3] = a.x; V[i * 3 + 1] = a.y; V[i * 3 + 2] = a.z; }
      // a trunk or a post: its axis (where it stands) when its foot is slim against its height
      if (V && s.slim === undefined) { let lo = 1e9, hi = -1e9; const U = s.up = V3().setFromMatrixPosition(s.M).normalize(); for (let i = 0; i < V.length; i += 3) { const h = V[i] * U.x + V[i + 1] * U.y + V[i + 2] * U.z; lo = Math.min(lo, h); hi = Math.max(hi, h); } const mid = V3(); let k = 0, rad = 0; for (let j = 0; j < 2; j++) { for (let i = 0; i < V.length; i += 3) { a.set(V[i], V[i + 1], V[i + 2]); const h = a.dot(U); if (h > lo + (hi - lo) * .3 || h < lo + (hi - lo) * .04) continue; a.addScaledVector(U, -h); if (!j) { mid.add(a); k++; } else rad += a.distanceTo(mid) / k; } if (!j) mid.multiplyScalar(1 / Math.max(1, k)); } s.slim = k > 5 && rad < (hi - lo) * .16 && hi - lo > 1.2; s.axis = mid; }
      const A = V || pos.array, get = (v, i) => { const k = ix ? ix.getX(i) : i; return v.set(A[k * 3], A[k * 3 + 1], A[k * 3 + 2]); };
      for (let i = 0; i < n; i += 3) { get(a, i); get(b, i + 1); get(d, i + 2); c.copy(a).add(b).add(d).multiplyScalar(1 / 3); const m = Math.sqrt(Math.max(c.distanceToSquared(a), c.distanceToSquared(b), c.distanceToSquared(d)));
        if (m > g ? !balls.some(q => q.p.distanceTo(c) < q.r + m) : !near(c, m)) continue; const N = V3().subVectors(b, a).cross(V3().subVectors(d, a)); if (N.lengthSq() < 1e-12) continue; N.normalize(); if (s.flip) N.negate();
        const t = {a: a.clone(), b: b.clone(), c: d.clone(), n: N, s: si, i}; any = true; const id = this.T.push(t) - 1;
        const lo = [0, 0, 0], hi = [0, 0, 0]; ['x', 'y', 'z'].forEach((e, q) => { lo[q] = Math.floor(Math.min(a[e], b[e], d[e]) / CELL); hi[q] = Math.floor(Math.max(a[e], b[e], d[e]) / CELL); });
        for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { const K = (x + 512) * 1048576 + (y + 512) * 1024 + z + 512; let L = this.cell.get(K); if (!L) this.cell.set(K, L = []); L.push(id); } }
      if (any) this.src.push(s); } this.tri = new THREE.Triangle(); this.q = V3(); this.ray = new THREE.Ray(); this.mark = new Int32Array(this.T.length); this.no = 0; }
  // the nearest spot of any surface within m of p (seen from the side it is on): {p, t} or null
  closest(p, m) { let best = m * m, hit = null; const n = ++this.no, e = Math.ceil(m / CELL); const X = Math.floor(p.x / CELL), Y = Math.floor(p.y / CELL), Z = Math.floor(p.z / CELL);
    for (let x = -e; x <= e; x++) for (let y = -e; y <= e; y++) for (let z = -e; z <= e; z++) { const L = this.cell.get((X + x + 512) * 1048576 + (Y + y + 512) * 1024 + Z + z + 512); if (!L) continue;
      for (const id of L) { if (this.mark[id] === n) continue; this.mark[id] = n; const t = this.T[id]; if (Math.abs((p.x - t.a.x) * t.n.x + (p.y - t.a.y) * t.n.y + (p.z - t.a.z) * t.n.z) > m) continue; this.tri.set(t.a, t.b, t.c).closestPointToPoint(p, this.q); const d = this.q.distanceToSquared(p); if (d < best) { best = d; hit = {p: this.q.clone(), t}; } } }
    return hit; }
  // on or right in front of a door: it is in use, nothing grows across it
  door(p) { for (const d of this.doors) if (d.b.distanceToPoint((this.dp || (this.dp = V3())).copy(p).applyMatrix4(d.M)) < .06) return true; return false; }
  // which way a surface looks: a solid thing's own outside; a sheet (seen from both sides) the side next to n
  side(t, n) { const o = t.n.clone(); return this.src[t.s].two && o.dot(n) < 0 ? o.negate() : o; }
  // the first surface from p along d (unit) within m
  cast(p, d, m) { let best = m, hit = null; const n = ++this.no; this.ray.origin.copy(p); this.ray.direction.copy(d); const seen = new Set();
    for (let s = 0; s <= m + CELL; s += CELL * .45) { const f = Math.min(s, m), X = Math.floor((p.x + d.x * f) / CELL), Y = Math.floor((p.y + d.y * f) / CELL), Z = Math.floor((p.z + d.z * f) / CELL);
      for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) { const K = (X + x + 512) * 1048576 + (Y + y + 512) * 1024 + Z + z + 512; if (seen.has(K)) continue; seen.add(K); const L = this.cell.get(K); if (!L) continue;
        for (const id of L) { if (this.mark[id] === n) continue; this.mark[id] = n; const t = this.T[id]; if (!this.src[t.s].two && t.n.dot(d) > .01) continue; const r = this.ray.intersectTriangle(t.a, t.b, t.c, false, this.q); if (!r) continue; const l = this.q.distanceTo(p); if (l < best) { best = l; hit = {p: this.q.clone(), t, d: l}; } } }
      if (hit && best < s - CELL) break; }
    return hit; } }

/* ---------------------------------------------------------------- the dabs */
const facing = d => d.e == null ? null : V3(Math.cos(d.e) * Math.cos(d.y || 0), Math.sin(d.e), Math.cos(d.e) * Math.sin(d.y || 0));
// what a brush mark is on the planet: {d, D, p (its middle), N (the way its surface faces), r, lo (0..1 strength)}
function mark(w, d) { const u = unit(d), h = d.l != null ? d.l : w.surfaceTop ? w.surfaceTop(u) : w.hU(u); return {d, D: BY[d.a], u, p: u.clone().multiplyScalar(w.R + h), N: facing(d) || u, thing: d.l != null, r: Math.max(.2, d.r || 2), dn: cl((d.n == null ? 100 : d.n) / 100, .02, 3)}; }
// later eraser marks (a column, like every erasing): how far outside the nearest one u lies, in m
const erasers = (w, L, i) => { const E = []; for (let j = i + 1; j < L.length; j++) if (isErase(L[j])) E.push([unit(L[j]), L[j].r || 4]); return E; };
const cutAt = (w, E, p) => { let m = 9; if (!E.length) return m; const l = p.length(); for (const [u, r] of E) m = Math.min(m, Math.acos(cl((p.x * u.x + p.y * u.y + p.z * u.z) / l, -1, 1)) * w.R - r); return m; };

/* ---------------------------------------------------------------- buckets: one mesh per surface, material and stroke kind */
class Bucket { constructor() { this.pos = []; this.nrm = []; this.uv = []; this.col = []; this.gw = []; this.idx = []; this.mod = []; } get n() { return this.pos.length / 3; } }
const TV = V3();
function put(B, S, s, p, n) { TV.copy(p).applyMatrix4(s.inv); B.pos.push(TV.x, TV.y, TV.z); TV.copy(n).transformDirection(s.inv); B.nrm.push(TV.x, TV.y, TV.z); }
function modOf(s, t) { const a = s.o.geometry.attributes.pbMod; if (!a) return 0; const ix = s.o.geometry.index; return a.getX(ix ? ix.getX(t.i) : t.i); }
function finish(w, s, B, mat, extra) { if (!B.idx.length) return null; const g = new THREE.BufferGeometry(), F = (k, n) => g.setAttribute(k, new THREE.Float32BufferAttribute(B[k === 'position' ? 'pos' : k === 'normal' ? 'nrm' : k === 'color' ? 'col' : k === 'pbMod' ? 'mod' : k], n));
  F('position', 3); F('normal', 3); if (B.uv.length) F('uv', 2); if (B.col.length) F('color', 3); if (B.gw.length) F('gw', 4); if (extra) for (const k in extra) g.setAttribute(k, new THREE.Float32BufferAttribute(extra[k][0], extra[k][1]));
  if (s.o.geometry.attributes.pbMod) F('pbMod', 1); g.setIndex(B.idx); g.computeBoundingSphere(); g.boundingSphere.radius += .3;
  const m = new THREE.Mesh(g, mat); m.userData.growth = true; m.userData.rz = 0; m.userData.src = s.o; w.geos.push(g);
  if (s.ground) { m.matrixAutoUpdate = false; m.matrix.copy(s.M); m.renderOrder = -6; w.root.add(m); } else { m.matrixAutoUpdate = true; s.o.add(m); }
  // a thing already broken into cells or seen through takes its new coat along at the next build
  (w._growth || (w._growth = [])).push(m); return m; }

/* ---------------------------------------------------------------- moss */
// 0 in the crease between two cushions, 1 on the crown of one
function dome(x, y, z) { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z); let a = 9, b = 9; for (let p = i - 1; p < i + 2; p++) for (let q = j - 1; q < j + 2; q++) for (let o = k - 1; o < k + 2; o++) { const l = (p + .15 + .7 * hs(p, q, o) - x) ** 2 + (q + .15 + .7 * hs(p + 91, q, o) - y) ** 2 + (o + .15 + .7 * hs(p, q + 91, o) - z) ** 2; if (l < a) { b = a; a = l; } else if (l < b) b = l; } return ss(cl((Math.sqrt(b) - Math.sqrt(a)) / .6, 0, 1)); }
// TUFTS: what makes it moss. Little plants stand all over the coat, each its own size, turn and shade: fronds, needles or
// stars. At the rim they lean outward and thin out to single ones, so there is no edge to see
const TUFT = {fern: {gap: .024, dark: [.09, .16, .035], tip: [.47, .64, .15], dry: [.62, .62, .18]}, cushion: {gap: .031, dark: [.17, .21, .045], tip: [.62, .68, .19], dry: [.74, .66, .21]}, star: {gap: .037, dark: [.075, .15, .05], tip: [.38, .57, .19], dry: [.6, .62, .22]}};
const TUFTMAX = 80000;
function tufts(w, s, D, sz, F, id, X, M0, coatMesh) { const K = TUFT[D.pic], sc = Math.sqrt(sz / 100), gp = X.gp[0], gn = X.gn[0], gc = X.gc[0], gh = X.gh[0], B = new Bucket(), GA = [], q = rng(Math.floor(gp.length * 7 + Math.abs(gp[0] || 0) * 1000) || 1);
  const A = V3(), Bb = V3(), C = V3(), n = V3(), p = V3(), t1 = V3(), t2 = V3(), dir = V3(), side = V3(), P = V3(), N = V3(), gr = V3(), U = V3(), W = V3(), get = (v, a, i) => v.set(a[i * 3], a[i * 3 + 1], a[i * 3 + 2]);
  let area = 0; for (let i = 0; i < F.length; i += 4) { const a = id[F[i]], b = id[F[i + 1]], c = id[F[i + 2]]; if (a < 0 || b < 0 || c < 0 || Math.max(gc[a], gc[b], gc[c]) < .26) continue; get(A, gp, a); get(Bb, gp, b).sub(A); get(C, gp, c).sub(A); area += Bb.cross(C).length() / 2; }
  let gap = K.gap * sc * (s.ground ? 1 : .8); const big = Math.max(1, Math.sqrt(area / (gap * gap) * .8 / TUFTMAX)); gap *= big; const bs = sc * Math.min(2.7, big), seen = new Set();
  const vtx = (v, nn, col, cr, al, kind, sp) => { put(B, null, s, v, nn); TV.copy(p).applyMatrix4(s.inv); GA.push(TV.x, TV.y, TV.z); B.col.push(col[0], col[1], col[2]); B.gw.push(cr, al, kind, sp); };
  const mix = (a, b, k, l) => [(a[0] + (b[0] - a[0]) * k) * l, (a[1] + (b[1] - a[1]) * k) * l, (a[2] + (b[2] - a[2]) * k) * l];
  for (let f = 0; f < F.length; f += 4) { const a = id[F[f]], b = id[F[f + 1]], c = id[F[f + 2]]; if (a < 0 || b < 0 || c < 0 || Math.max(gc[a], gc[b], gc[c]) < .26) continue;
    get(A, gp, a); get(Bb, gp, b).sub(A); get(C, gp, c).sub(A); W.copy(Bb).cross(C); const dbl = W.length(); if (dbl < 1e-7) continue; W.multiplyScalar(1 / dbl);
    gr.copy(t1.copy(C).cross(W)).multiplyScalar(gc[b] - gc[a]).addScaledVector(t2.copy(W).cross(Bb), gc[c] - gc[a]).multiplyScalar(-1 / dbl); const gl = gr.length();   // the way out of the patch
    let m = dbl / 2 / (gap * gap) * 6; m = Math.floor(m) + (q() < m % 1 ? 1 : 0);
    while (m-- > 0) { let u = q(), v = q(); if (u + v > 1) { u = 1 - u; v = 1 - v; } p.copy(A).addScaledVector(Bb, u).addScaledVector(C, v); const o = 1 - u - v, cc = gc[a] * o + gc[b] * u + gc[c] * v, dm = gh[a] * o + gh[b] * u + gh[c] * v;
      const n3 = noise(p.x * 5, p.y * 5, p.z * 5), n4 = noise(p.x * 14 + 7, p.y * 14, p.z * 14), e = cc + (n3 * .6 + n4 * .4 - .5) * (s.ground ? .42 : .7) * (1 - ss(cl((cc - .5) / .25, 0, 1))); if (e < .34 || e < .6 && q() > .1 + (e - .34) * 3.4 || !s.ground && e < (Math.abs(W.dot(TV.copy(p).normalize())) < .5 ? .54 : .46)) continue;
      const ck = Math.floor(p.x / gap) + ',' + Math.floor(p.y / gap) + ',' + Math.floor(p.z / gap); if (seen.has(ck)) continue; seen.add(ck);
      n.set(gn[a * 3] * o + gn[b * 3] * u + gn[c * 3] * v, gn[a * 3 + 1] * o + gn[b * 3 + 1] * u + gn[c * 3 + 1] * v, gn[a * 3 + 2] * o + gn[b * 3 + 2] * u + gn[c * 3 + 2] * v).normalize(); U.copy(p).normalize();
      t1.set(q() - .5, q() - .5, q() - .5); t1.addScaledVector(n, -t1.dot(n)).normalize(); t2.copy(n).cross(t1);
      const dq = dm < .34 ? 0 : dm < .66 ? .5 : 1, rim = 1 - ss(cl((e - .38) / .5, 0, 1)), age = noise(p.x * .55 + 40, p.y * .55, p.z * .55) * .75 + noise(p.x * 2.2 + 140, p.y * 2.2, p.z * 2.2) * .25, wet = noise(p.x * 1.7 + 70, p.y * 1.7, p.z * 1.7), light = (D.pic === 'cushion' ? .58 + .66 * dq : .74 + .5 * dq) * (.97 + .06 * q()) * (.86 + .28 * noise(p.x * .8 + 90, p.y * .8, p.z * .8)), tipc = mix(K.tip, K.dry, ss(cl((age - .5) / .2, 0, 1)) * .9 + .25 * q() * wet, light), dark = mix(K.dark, K.tip, .62 + rim * .2, light * .92), st = 1 - Math.abs(n.dot(U)), z = bs * (D.pic === 'fern' ? 1.12 : 1.42) * (.7 + .6 * q()) * (1 - .68 * rim) * (1 - .4 * st * rim) * (s.ground ? 1 : D.pic === 'cushion' ? .85 : .68) * (D.pic === 'star' ? .6 + 1.5 * ss(cl(noise(p.x * 1.7 + 15, p.y * 1.7, p.z * 1.7) * 2.2 - .75, 0, 1)) * (.5 + .7 * q()) : .8 + .45 * n3), a0 = q() * 6.2832;
      // which way a leaf of it points: round about, out over the rim, and down a steep face
      const lean = (an, k) => { dir.copy(t1).multiplyScalar(Math.cos(an)).addScaledVector(t2, Math.sin(an)); if (gl > .3) dir.addScaledVector(gr, rim * .9 * (1 - .8 * st) / gl); dir.addScaledVector(U, -st * k); dir.addScaledVector(n, -dir.dot(n)); if (dir.lengthSq() < 1e-4) dir.copy(t1); dir.normalize(); side.copy(n).cross(dir); };
      const md = M0[F[f]];
      if (D.pic === 'fern') { const k = (big > 1.25 ? 3 : 4) + (q() < .4 ? 1 : 0); for (let i = 0; i < k; i++) { lean(a0 + i * 6.2832 / k + (q() - .5) * 1.1, .8); const l = z * (.013 + .012 * q()), wd = .0036 * z + l * .14, up = .4 + .55 * q(), l1 = .93 + .13 * q(), i0 = B.n, sp = 5 + Math.floor(q() * 3);
          [[0, 0, 0], [1, 1, up * .5]].forEach(([t, x, h], j) => { P.copy(p).addScaledVector(dir, l * x).addScaledVector(n, l * h); N.copy(n); const col = mix(dark, tipc, t < .1 ? .2 : 1, l1), ww = wd * (j ? .85 : 1); vtx(P.addScaledVector(side, -ww), N, col, -1, t, 1, sp); vtx(P.addScaledVector(side, 2 * ww), N, col, 1, t, 1, sp); });
          B.idx.push(i0, i0 + 1, i0 + 2, i0 + 1, i0 + 3, i0 + 2); for (let j = 0; j < 4; j++) B.mod.push(md); } }
      else if (D.pic === 'cushion') { const k = 7 + Math.floor(q() * 3); for (let i = 0; i < k; i++) { lean(a0 + i * 2.4, .4); const l = z * (.0105 + .007 * q()), x = l * (.5 + 1.15 * Math.sqrt(i / k)), wd = z * .0066, i0 = B.n, l1 = .93 + .13 * q(); N.copy(n); P.copy(p).addScaledVector(dir, x * .5); vtx(P.addScaledVector(side, -wd), N, dark, 0, 0, 0, 0); vtx(P.addScaledVector(side, 2 * wd), N, dark, 0, 0, 0, 0);
          P.copy(p).addScaledVector(dir, x).addScaledVector(n, l); vtx(P, N, mix(dark, tipc, 1, l1 * 1.05), 0, 1, 0, 0); B.idx.push(i0, i0 + 1, i0 + 2); B.mod.push(md, md, md); }
        if (e > .6 && wet > .6 && q() < .07) { lean(a0, 0); const l = z * (.07 + .05 * q()), i0 = B.n, red = [.42, .2, .06], cap = [.55, .33, .08], wd = .0022 * bs, H = V3().copy(p).addScaledVector(n, l).addScaledVector(dir, l * .25); N.copy(n);   // a fruit stalk with its little capsule
          vtx(P.copy(p).addScaledVector(side, -wd), N, red, 0, 0, 0, 0); vtx(P.copy(p).addScaledVector(side, wd), N, red, 0, 0, 0, 0); vtx(P.copy(H).addScaledVector(side, wd), N, red, 0, 1, 0, 0); vtx(P.copy(H).addScaledVector(side, -wd), N, red, 0, 1, 0, 0);
          vtx(P.copy(H).addScaledVector(side, -wd * 3.6), N, cap, 0, 1, 0, 0); vtx(P.copy(H).addScaledVector(side, wd * 3.6), N, cap, 0, 1, 0, 0); vtx(P.copy(H).addScaledVector(dir, .02 * bs).addScaledVector(n, -.004 * bs), N, cap, 0, 1, 0, 0); B.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3, i0 + 4, i0 + 5, i0 + 6); for (let j = 0; j < 7; j++) B.mod.push(md); } }
      else { const k = 6 + Math.floor(q() * 2), hh = z * (.006 + .013 * q()), l0 = z * (.02 + .008 * q()); for (let y = 0; y < 2; y++) for (let i = 0; i < (y ? 3 : k); i++) { lean(a0 + (i + y * .5) * 6.2832 / (y ? 3 : k) + (q() - .5) * .25, .25); const l = l0 * (y ? .5 : .85 + .3 * q()), wd = l * .2, i0 = B.n, r1 = y ? 1.1 : .32, l1 = (y ? 1.2 : .95) * (.96 + .08 * q()); N.copy(n);   // a star seen from above, a small one standing in the middle of it
            vtx(P.copy(p).addScaledVector(n, hh), N, mix(dark, tipc, y ? .5 : .15, 1), 0, 0, 0, 0); P.copy(p).addScaledVector(dir, l * .45).addScaledVector(n, hh + l * .45 * r1 * 1.25); vtx(P.addScaledVector(side, -wd), N, mix(dark, tipc, .7, l1), 0, .5, 0, 0); vtx(P.addScaledVector(side, 2 * wd), N, mix(dark, tipc, .7, l1 * .8), 0, .5, 0, 0);
            vtx(P.copy(p).addScaledVector(dir, l).addScaledVector(n, hh + l * r1 * .8), N, mix(dark, tipc, 1, l1 * 1.1), 0, 1, 0, 0); B.idx.push(i0, i0 + 1, i0 + 3, i0, i0 + 3, i0 + 2); B.mod.push(md, md, md, md); } } } }
  const m = finish(w, s, B, tuftMat(w, D), {ga: [GA, 3]}); if (m) { m.userData.tufts = 1; m.renderOrder = coatMesh.renderOrder; } return m; }
function coat(w, S, marks, L, layer, live) { const D = marks[0].D, sz = marks[0].d.s || 100, sc = Math.sqrt(sz / 100), LIM = cl(Math.sqrt(marks.reduce((a, m) => a + m.r * m.r, 0) * 1.5e-4), D.puff > .9 ? .13 : .2, .4), R = w.R, made = []; const LIMS = Math.min(LIM, Math.max(.11, LIM * .6));   // finer on things: the edge climbs their bark
  const g = Math.max(1, ...marks.map(m => m.r)) * 1.35, H = new Map(), key = (x, y, z) => x + ',' + y + ',' + z; marks.forEach(m => { m.E = erasers(w, L, m.i); m.fe = m.N.clone(); });
  for (const m of marks) { const x = Math.floor(m.p.x / g), y = Math.floor(m.p.y / g), z = Math.floor(m.p.z / g); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) { const K = key(x + i, y + j, z + k); let q = H.get(K); if (!q) H.set(K, q = []); q.push(m); } }
  // up a trunk or a wall it climbs in tongues
  const tongue = p => { const l = p.length(), h = l - R, q = 1 - h * .75 / l; return cl(-1.95 + 4 * noise(p.x * 4.2 * q + 60, p.y * 4.2 * q, p.z * 4.2 * q) + 1.1 * noise(p.x * 8 * q, p.y * 8 * q, p.z * 8 * q), .42, 2.6); };
  // how thick the moss is at p (0..1): the strokes flow into each other, and their outline wanders so it is never a circle
  const cov = (p, n) => { const Q = H.get(key(Math.floor(p.x / g), Math.floor(p.y / g), Math.floor(p.z / g))); if (!Q) return 0; let c = 0, wob = -1, tg = 1, out = 9; const steep = 1 - ss(cl((Math.abs(n.dot(TV.copy(p).normalize())) - .3) / .4, 0, 1)), hp = p.length();
    for (const m of Q) { const d = m.p.distanceTo(p); if (d > m.r * 1.35) continue; if (!m.E.length) out = Math.min(out, d / m.r); if (m.thing && n.dot(m.N) < -.25) continue; if (wob < 0) { tg = steep > 0 ? tongue(p) : 1; wob = (.74 + .56 * (noise(p.x * .8 + 5, p.y * .8, p.z * .8) * .65 + noise(p.x * 2.3, p.y * 2.3 + 9, p.z * 2.3) * .35)); }
      if (!m.thing && n.dot(TV.copy(p).normalize()) > .6 && hp - m.p.length() > .35) wob = Math.max(wob, 1.32);   // the top of a stone in the brush is mossed right over
      const up = steep * cl((hp - m.p.length()) / (m.r * .45) - .15, 0, 1);
      let e = ss(cl((1 - d / (m.r * Math.min(2.1, wob * (1 + (tg - 1) * up * cl(d / m.r * 1.8 - .5, 0, 1))))) / (.55 + .4 * up), 0, 1)) * Math.min(1.15, .35 + .65 * m.dn); if (m.dn < 1) e *= .6 + .4 * m.dn; if (m.E.length) e *= cl(cutAt(w, m.E, p) / .5 + noise(p.x * 2, p.y * 2, p.z * 2) * .6 - .3, 0, 1); if (e > c) c = e; }
    if (c > 0 && c < .9 && n.dot(TV.copy(p).normalize()) > -.1) { const nz = (noise(p.x * 3.1 + 80, p.y * 3.1, p.z * 3.1) * .7 + noise(p.x * 6.7, p.y * 6.7 + 33, p.z * 6.7) * .3 - .5) * 1.8 * (1 - ss(cl((c - .45) / .45, 0, 1))) * Math.min(1, c * 6); c = cl(c + nz * (1 - .5 * steep), 0, 1); }   // bays, and islands off the shore
    const dw = n.dot(TV.copy(p).normalize()); if (dw < -.15 && c > 0) { TV.copy(p).normalize(); c *= 1 - ss(cl((-dw - .15) / .6, 0, 1)) * .9 * ss(cl((p.length() - R - w.hU(TV) - .3) / .5, 0, 1)); }   // little grows on an underside, but where a thing stands on the ground the moss runs through
    // small cushions stand by themselves outside it, fewer the farther out
    if (steep < .3 && out < 1.25 && c < .6 && n.dot(TV.copy(p).normalize()) > .5) c = Math.max(c, .7 * cl((1.24 - out) / .3, 0, 1) * ss(cl((noise(p.x * 2.6 + 300, p.y * 2.6, p.z * 2.6) * .8 + noise(p.x * 8 + 300, p.y * 8, p.z * 8) * .2 - .58 - .2 * Math.max(0, out - .75)) / .16, 0, 1)));
    // a steep stone is mossed in patches: the rock shows between them
    if (c > 0 && steep > .3 && !marks[0].thing && hp - R > .25) c *= 1 - Math.min(1, steep * 1.3) * ss(cl((hp - R - w.hU(TV) - .2) / .6 + noise(p.x * 3 + 70, p.y * 3, p.z * 3) * .8 - .4, 0, 1)) * ss(cl((noise(p.x * 1.15 + 210, p.y * 1.15, p.z * 1.15) * .75 + noise(p.x * 5.2, p.y * 5.2 + 88, p.z * 5.2) * .25 - .54) / .08, 0, 1));
    if (c > 0) { const gp = noise(p.x * 1.25 + 120, p.y * 1.25, p.z * 1.25) * .6 + noise(p.x * 4 + 9, p.y * 4, p.z * 4) * .4; c *= 1 - ss(cl((.06 - gp) / .1, 0, 1)); }   // bare spots, more of them on steep dry faces
    return c; };
  const q0 = V3(), by = new Map(); S.T.forEach(t => { let q = by.get(t.s); if (!q) by.set(t.s, q = []); q.push(t); });
  for (const [si, T] of by) { const s = S.src[si], VX = new Map(), LM = s.ground ? LIM : LIMS, P0 = [], N0 = [], C0 = [], M0 = [], F = [], AR = [], ED = [];
    // corners shared by place (the art's hard edges would tear open when it is lifted)
    const vert = (p, n, md) => { const k = Math.round(p.x * 500) + ',' + Math.round(p.y * 500) + ',' + Math.round(p.z * 500) + (md ? ',' + md : ''); let i = VX.get(k); if (i === undefined) { i = P0.length; VX.set(k, i); P0.push(p.clone()); N0.push(V3()); C0.push(-1); M0.push(md); AR.push(0); ED.push(9); } return i; };
    // up a trunk it climbs in tongues, highest on one side: how high at each side of it
    const AX = s.slim && !marks[0].thing ? V3(1, .3, .2).addScaledVector(s.up, -s.up.dot(V3(1, .3, .2))).normalize() : null, AY = AX && V3().crossVectors(s.up, AX), sd = AX ? s.axis.x * 3.1 + s.axis.z * 1.7 + 50 : 0;
    const climbs = (p, c0) => { const U = TV.copy(p).normalize(), h = p.length() - R - w.hU(U); TV.copy(p).addScaledVector(s.up, -p.dot(s.up)).sub(s.axis); const x = TV.dot(AX), y = TV.dot(AY), l = Math.hypot(x, y) || 1; let c = 0; for (const m of marks) { if (m.E.length) return c0; const v = q0.copy(p).sub(m.p); const dh = v.addScaledVector(s.up, -v.dot(s.up)).length(); if (dh > m.r) continue;
      const a = noise(x / l * 1.3 + sd, y / l * 1.3 + 20, sd) * .55 + noise(x / l * 3.4 + sd, y / l * 3.4, 7) * .45, H = m.r * (.1 + 1.15 * ss(cl((a - .4) / .32, 0, 1)) * (.55 + .45 * m.dn)); c = Math.max(c, ss(cl((H - h + (noise(p.x * 4, p.y * 4, p.z * 4) - .5) * .35) / .3 + .45, 0, 1)) * ss(cl((1 - dh / m.r) / .3, 0, 1))); } return c; };
    const cov0 = i => { if (C0[i] >= 0) return C0[i]; let c = cov(P0[i], NR[i]); if (AX && Math.abs(NR[i].dot(TV.copy(P0[i]).normalize())) < .6) c = climbs(P0[i], c); else if (AX && P0[i].length() - R - w.hU(TV) > .35) c = 0; if (c > 0 && TH[i] < .09 && ED[i] < .06 && P0[i].length() - R - w.hU(TV.copy(P0[i]).normalize()) > .5) c *= cl(NR[i].dot(TV.copy(P0[i]).normalize()) * 1.6 - .2, 0, 1); return (C0[i] = c); }, TH = [], NR = [];   // TH = how thick the thing is there; a thin twig only carries moss on top
    const split = (a, b, c, n, md, dep) => { const ab = a.distanceTo(b), bc = b.distanceTo(c), ca = c.distanceTo(a);
      if (dep < 9 && Math.max(ab, bc, ca) > LM) { const ct = V3().add(a).add(b).add(c).multiplyScalar(1 / 3), m = Math.max(ct.distanceTo(a), ct.distanceTo(b), ct.distanceTo(c)); const Q = marks.length < 40 ? marks : H.get(key(Math.floor(ct.x / g), Math.floor(ct.y / g), Math.floor(ct.z / g))) || (m > g * .5 ? marks : []); if (!Q.some(q => q.p.distanceTo(ct) < q.r * 1.35 + m)) return;
        const x = ab > LM ? a.clone().add(b).multiplyScalar(.5) : null, y = bc > LM ? b.clone().add(c).multiplyScalar(.5) : null, z = ca > LM ? c.clone().add(a).multiplyScalar(.5) : null, f = (i, j, k) => split(i, j, k, n, md, dep + 1);
        if (x && y && z) { f(a, x, z); f(x, b, y); f(z, y, c); f(x, y, z); } else if (x && y) { f(x, b, y); f(a, x, y); f(a, y, c); } else if (y && z) { f(y, c, z); f(a, b, y); f(a, y, z); } else if (z && x) { f(a, x, z); f(x, b, c); f(x, c, z); }
        else if (x) { f(a, x, c); f(x, b, c); } else if (y) { f(a, b, y); f(a, y, c); } else { f(a, b, z); f(z, b, c); } return; }
      const i = vert(a, n, md), j = vert(b, n, md), k = vert(c, n, md); if (gcol) for (const q of [i, j, k]) { const o = GC[q] || (GC[q] = [0, 0, 0, 0]); o[0] += gcol[0]; o[1] += gcol[1]; o[2] += gcol[2]; o[3]++; } if (i === j || j === k || k === i) return; const ar = V3().subVectors(b, a).cross(V3().subVectors(c, a)).length() / 2; const ed = Math.min(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)); [i, j, k].forEach(q => { N0[q].addScaledVector(n, ar + 1e-6); AR[q] += ar + 1e-6; ED[q] = Math.min(ED[q], ed); }); F.push(i, j, k, ar); };
    const GA0 = s.ground && s.o.material.vertexColors && !s.o.material.map && s.o.geometry.attributes.color, GI = s.o.geometry.index, GC = []; let gcol = null; const PT = GA0 ? L.filter(d => /^path:/.test(d.a)).map(d => [unit(d), (d.r || 2) + .3]) : [], onPath = t => { if (!PT.length) return false; TV.copy(t.a).add(t.b).add(t.c).normalize(); for (const [u, r] of PT) if (TV.distanceTo(u) * R < r + t.a.distanceTo(t.b) * .5) return true; return false; };   // the bare ground's own colour: the coat's rim turns into it
    for (const t of T) { gcol = null; if (GA0 && !onPath(t)) { gcol = [0, 0, 0]; for (let e = 0; e < 3; e++) { const v = GI ? GI.getX(t.i + e) : t.i + e; gcol[0] += GA0.getX(v) / 3; gcol[1] += GA0.getY(v) / 3; gcol[2] += GA0.getZ(v) / 3; } } split(t.a, t.b, t.c, t.n, modOf(s, t), 0); }
    // the moss smooths the stone's hard edges over: its own normals are eased with their neighbours'
    for (let i = 0; i < P0.length; i++) { const b = Math.acos(cl(N0[i].length() / AR[i], -1, 1)); TH.push(b > .05 ? ED[i] / b : 9); NR.push(N0[i].normalize().clone()); }
    for (let z = 0; z < (D.puff > .9 ? 8 : 3); z++) { const A = N0.map(n => n.clone()); for (let i = 0; i < F.length; i += 4) for (let k = 0; k < 3; k++) { const a = F[i + k], b = F[i + (k + 1) % 3]; if (N0[a].dot(N0[b]) > -.2) { A[a].addScaledVector(N0[b], .5); A[b].addScaledVector(N0[a], .5); } } A.forEach((n, i) => N0[i].copy(n).normalize()); }
    const ease = V => { const A = new Float32Array(V.length), cn = new Float32Array(V.length); for (let i = 0; i < F.length; i += 4) for (let k = 0; k < 3; k++) { const a = F[i + k], b = F[i + (k + 1) % 3]; A[a] += V[b]; A[b] += V[a]; cn[a]++; cn[b]++; } for (let i = 0; i < A.length; i++) A[i] = cn[i] ? A[i] / cn[i] : V[i]; return A; };
    if (!s.ground) for (let i = 0; i < P0.length; i++) { cov0(i); const t = NR[i].dot(TV.copy(P0[i]).normalize()); if (C0[i] > 0 && TH[i] > .09) C0[i] = Math.min(1, C0[i] + .4 * ss(cl((t - .35) / .4, 0, 1)) * cl(C0[i] * 5, 0, 1)); }   // it likes the tops, where the rain stays
    let most = 0; for (let i = 0; i < P0.length; i++) most = Math.max(most, cov0(i)); if (most < .6 && !s.ground) continue;   // a few crumbs at the brush's edge are dirt, not moss
    { const up = Int32Array.from(P0, (v, i) => i), root = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, pk = new Float32Array(P0.length);   // the same for every patch on its own
      for (let i = 0; i < F.length; i += 4) for (let k = 0; k < 3; k++) { const a = F[i + k], b = F[i + (k + 1) % 3]; if (C0[a] > .3 && C0[b] > .3) up[root(a)] = root(b); } for (let i = 0; i < P0.length; i++) { const r = root(i); pk[r] = Math.max(pk[r], C0[i]); } for (let i = 0; i < P0.length; i++) if (pk[root(i)] < (s.ground ? .62 : .72)) C0[i] = Math.min(C0[i], .02); for (let i = 0; i < P0.length; i++) if (!s.ground && TH[i] < .05 && ED[i] < .05) C0[i] = Math.min(C0[i], .02); if (!s.ground) { const E = ease(ease(C0)); for (let i = 0; i < C0.length; i++) if (C0[i] < .6) C0[i] = E[i]; } }
    if (!s.ground) { const E = ease(ease(ease(ease(C0)))); for (let i = 0; i < C0.length; i++) C0[i] = Math.min(C0[i], E[i] + (Math.abs(NR[i].dot(TV.copy(P0[i]).normalize())) < .5 ? .05 : .2)); }
    if (s.ground) { const E = ease(ease(ease(C0))); for (let i = 0; i < C0.length; i++) if (E[i] > .55) C0[i] = Math.max(C0[i], E[i] - .02); }   // nor small ones in the open
    // it fills the hollows and steps of a stone: how far the smoothed-over shape stands out from the stone at each corner
    if (!s.ground) { for (let z = 0; z < 3; z++) { const E = ease(ease(ease(C0))); for (let i = 0; i < C0.length; i++) if (E[i] > .72) C0[i] = Math.max(C0[i], E[i] - .02); } }   // no pinholes on a small tilted face
    const fill = new Float32Array(P0.length); if (!s.ground) { let P1 = P0; const cn = new Float32Array(P0.length); for (let z = 0; z < (D.puff > .9 ? 22 : 10); z++) { const A = P0.map(() => V3()); cn.fill(0); for (let i = 0; i < F.length; i += 4) for (let k = 0; k < 3; k++) { const a = F[i + k], b = F[i + (k + 1) % 3]; A[a].add(P1[b]); A[b].add(P1[a]); cn[a]++; cn[b]++; } A.forEach((v, i) => { if (cn[i] > 5) v.multiplyScalar(1 / cn[i]); else v.copy(P0[i]); }); P1 = A; }
      for (let i = 0; i < P0.length; i++) fill[i] = ED[i] < .06 && TH[i] < .09 ? 0 : cl(q0.subVectors(P1[i], P0[i]).dot(N0[i]) * 1.3, 0, D.puff > .9 ? .32 : .22); }
    // the swells; on a stone or a trunk they flow into each other, or its outline would turn into steps
    const swell = p => { const wq = D.puff > .9 ? (s.ground ? .8 : .3) : 1.7, kc = D.cell / sc, wx = noise(p.x * .8, p.y * .8, p.z * .8) * wq, wz = noise(p.x * .8 + 31, p.y * .8, p.z * .8) * wq, lo = noise(p.x * .37 + 3, p.y * .37, p.z * .37), am = ss(cl((lo - .12) / .42, 0, 1)), big = ss(cl((noise(p.x * .5 + 77, p.y * .5, p.z * .5) - .42) / .16, 0, 1)), kb = kc * .42, dm = cl(((1 - big) * dome(p.x * kc + wx, p.y * kc + wz, p.z * kc + wx) * (D.puff > .9 ? .75 : .6) + big * dome(p.x * kb + wx, p.y * kb + wz, p.z * kb + wx) * .9 + dome(p.x * kc * .45 + wz, p.y * kc * .45, p.z * kc * .45 + wx) * .25 + noise(p.x * 1.9, p.y * 1.9, p.z * 1.9) * .3) * (.35 + .65 * am) + .32 * (1 - am), 0, 1); return dm; };
    let DM = new Float32Array(P0.length); for (let i = 0; i < P0.length; i++) DM[i] = C0[i] > .02 ? swell(P0[i]) : 0;
    if (!s.ground) for (let z = 0; z < (D.puff > .9 ? 6 : 5); z++) DM = ease(DM);
    const B = new Bucket(), X = {gp: [[], 3], gn: [[], 3], gc: [[], 1], gh: [[], 1], gg: [[], 3]}, id = new Int32Array(P0.length).fill(-1), q = V3();
    // RM = no thicker than the twig it sits on (how round the art is there), FT = 1 at the foot of a thing, where its moss runs out onto the ground
    const RM = i => ED[i] < .06 ? TH[i] * .22 : 9, FT = i => s.ground || C0[i] < .3 ? 0 : (1 - ss(cl((P0[i].length() - R - w.hU(TV.copy(P0[i]).normalize())) / .4, 0, 1))) * cl(C0[i] * 1.4 - .4, 0, 1);
    // cushions: thick in the middle, down to nothing at the rim. The lift changes softly from one face of a stone to the next
    let LF = new Float32Array(P0.length); for (let i = 0; i < P0.length; i++) { const c = C0[i]; if (c <= .02) continue; const p = P0[i], top = N0[i].dot(TV.copy(p).normalize()), lo = noise(p.x * .37 + 3, p.y * .37, p.z * .37), am = ss(cl((lo - .22) / .4, 0, 1)), puff = (.2 + .8 * DM[i]) * (.5 + .9 * am) * ((D.puff > .9 ? .5 : .22) + (D.puff > .9 ? .5 : .78) * ss(cl((top - .1) / .6, 0, 1)));
      LF[i] = Math.min(RM(i), ((D.puff > .9 ? .15 : .02) + .5 * ss(cl((Math.abs(top) - .3) / .6, 0, 1))) * sc, c > .45 ? ss(cl((c - .45) / .55, 0, 1)) ** 1.5 * (.015 + (s.ground ? D.pic === 'cushion' ? .3 : .24 : .15) * puff * D.puff) * sc : 0) + fill[i] * ss(cl((c - .45) / .45, 0, 1)); }
    if (AX) for (let i = 0; i < LF.length; i++) if (FT(i) < .3) LF[i] = Math.min(LF[i], .03 * sc);   // a thin even fell on bark
    if (!s.ground) { const L0 = LF; for (let z = 0; z < (D.puff > .9 ? 9 : 8); z++) LF = ease(LF); for (let i = 0; i < LF.length; i++) LF[i] = Math.min(LF[i], RM(i), C0[i] > .45 ? (C0[i] - .45) * (FT(i) > .3 || Math.abs(NR[i].dot(TV.copy(P0[i]).normalize())) > .5 || D.puff > .9 ? .24 : .07) + L0[i] * .15 : 0); }
    const out = i => { if (id[i] >= 0) return id[i]; const p = P0[i], foot = FT(i), n = foot > .01 ? N0[i].clone().addScaledVector(TV.copy(p).normalize(), foot * 1.1).normalize() : N0[i], c = C0[i];
      q.copy(p).addScaledVector(n, .004 + .009 * cl((c - .4) / .3, 0, 1) + layer * .004 + LF[i]);
      if (foot > .01) { TV.copy(p).normalize(); const o = q0.copy(N0[i]).addScaledVector(TV, -N0[i].dot(TV)); q.addScaledVector(o.multiplyScalar(1 / Math.max(.5, o.length())), foot * foot * .17 * sc); } id[i] = B.n; put(B, S, s, q, n); B.uv.push(0, 0); B.mod.push(M0[i]); X.gp[0].push(q.x, q.y, q.z); X.gn[0].push(n.x, n.y, n.z); X.gc[0].push(c); X.gh[0].push(DM[i]); { const o = GC[i]; if (o) X.gg[0].push(o[0] / o[3], o[1] / o[3], o[2] / o[3]); else X.gg[0].push(-1, -1, -1); } return id[i]; };
    for (let i = 0; i < F.length; i += 4) { const [a, b, c] = [F[i], F[i + 1], F[i + 2]], m = Math.max(cov0(a), cov0(b), cov0(c)); if (m <= .02) continue; const A = [out(a), out(b), out(c)]; if (s.flip) A.reverse(); B.idx.push(...A); }
    const m = finish(w, s, B, mossMat(w, D, sz, layer), X); if (m) { made.push(m); const K = new THREE.Mesh(m.geometry, inkMat(w)); K.userData.growth = true; K.raycast = () => {}; K.renderOrder = m.renderOrder; m.add(K); const T = tufts(w, s, D, sz, F, id, X, M0, m); if (T) made.push(T); } }
  return made; }

/* ---------------------------------------------------------------- vines */
const LEAFMAX = 42000;
function vines(w, S, m, out) { const {d, D, r: R0, u} = m, q = rng(d.z || 1), g = () => (q() + q() + q() - 1.5) * .8, s = (d.s || 100) / 100, E = m.E, up = p => TV2.copy(p).normalize(), TV2 = V3(), TV3 = V3(), wis = D.id === 'vine:wisteria', ds = .1 * s, climb = Math.max(0, d.h == null ? D.h : d.h);
  const N = m.N.clone(), t1 = V3(q() - .5, q() - .5, q() - .5); t1.addScaledVector(N, -t1.dot(N)).normalize(); const t2 = V3().crossVectors(N, t1), base = m.p.length();
  // len, high1 = metres of stem along the ground (or the painted face) and up what it climbs, each with its own limit
  const aut = D.id === 'vine:autumn', leaves = out.leaves, stems = out.stems; let len = 0, high1 = 0, cap = 1e9, cap1 = 1e9;   // cap = what one plant may take of it, so a single root never eats it all
  const sh = m.share || 1, budget = Math.min(900, Math.PI * R0 * R0 * 8 * m.dn / s / sh + 1.2), wallMax = m.thing ? 0 : Math.min(900, 2 * R0 * climb * (aut ? 17 : 14) * m.dn / s / sh); const maxLeaf = out.leaves.length + 14000;
  // is p still under the brush (its outline wanders)? above 0 = in, by how much
  const inside = p => 1 - p.distanceTo(m.p) / (R0 * (.72 + .55 * noise(p.x * .9 + 50, p.y * .9, p.z * .9)));
  const start = () => { for (let k = 0; k < 14; k++) { const a = q() * 6.2832, l = Math.sqrt(q()) * R0 * .92, o = m.p.clone().addScaledVector(t1, Math.cos(a) * l).addScaledVector(t2, Math.sin(a) * l), lift = Math.min(3.5, R0 + .5), h = S.cast(o.clone().addScaledVector(N, lift), N.clone().negate(), lift * 2 + .5);
      if (!h) continue; const n = S.side(h.t, N); if (E.length && cutAt(w, E, h.p) < .05) continue; if (w.waterOn && w.wetU(h.p.clone().normalize())) continue; return {p: h.p, n, t: h.t}; } return null; };
  const leaf = (p, n, dir, t, rad, k, hang, at) => { if (leaves.length > maxLeaf || leaves.length > LEAFMAX) return null; if (E.length && cutAt(w, E, p) < .02 || S.door(p)) return null; const o = {p: p.clone(), at: (at || p).clone(), n: n.clone(), dir: dir.clone(), t, rad, k, hang, z: q(), z2: q(), z3: q(), z4: q(), s, D}; leaves.push(o); return o; };
  // a bunch of flowers on short spurs, long and short ones together
  const bunch = (p, n, t, v, flat) => { for (let k = 2 + Math.floor(q() * 4); k-- > 0;) leaves.push({fl: true, at: p.clone(), p: p.clone().addScaledVector(v, (q() - .5) * .34 * s), n: n.clone(), t, flat, dir: v.clone(), z: q(), z2: q(), z3: q(), z4: q(), s, D}); };
  function hangDown(p0, n0, t, L, rad, age) { if (S.src[t.s].ground && Math.abs(p0.length() - w.R - w.hU(up(p0))) < .4) return;   // nothing hangs from the ground itself
    if (!wis) rad *= .75; const pts = [{p: p0.clone(), r: rad, t}]; let p = p0.clone(), v = up(p).clone().negate().addScaledVector(n0, .5).normalize(), l = 0; const a = q() * 6.28, sw = V3().crossVectors(up(p), n0); if (sw.lengthSq() < .01) sw.copy(t1); sw.normalize();
    while (l < L) { v.lerp(up(p).clone().negate(), .28).addScaledVector(sw, Math.sin(l * 2.3 + a) * .2 + g() * .16).addScaledVector(n0, g() * .05).normalize(); const nx = p.clone().addScaledVector(v, ds); const h = S.cast(p, v, ds * 1.6); if (h && l > ds * 2) break; p = nx; l += ds; const f = Math.max(0, 1 - l / L); pts.push({p: p.clone(), r: rad * (.35 + .65 * f), t}); const o = V3(q() - .5, q() - .5, q() - .5).normalize(); leaf(p, o.addScaledVector(v, -o.dot(v)).normalize(), v, t, rad, .5 + .5 * Math.min(1, f * 1.6), true); if (wis && q() < .05) bunch(p, o, t, v, false); }
    const nP = pts.length; for (let i = 0; i < nP; i++) { const k = (nP - 1 - i) / Math.min(8, nP * .7); if (k < 1) pts[i].r = Math.max(.003 * s, pts[i].r * (.1 + .9 * k)); } if (nP > 2) { const z = pts[nP - 1]; for (const e of [.62, .5]) leaf(z.p, n0, v, t, rad, e, true); stems.push(pts); } len += l * .5; }
  const go = (o, dir, L, rad, depth, pre) => { let {p, n, t} = o, v = dir.clone(), turn = 0, l = 0, dry = 0; p = p.clone(); n = n.clone(); const pts = [...(pre || []), {p: p.clone(), n: n.clone(), r: rad, t}]; const reachUp = climb * (.55 + .6 * q()), side = q() < .5 ? 1 : -1; let nb = .25 + q() * .6, idle = 0; const own = [], nS = pre && pre.s0 != null ? pre.s0 : stems.length, nL = pre && pre.l0 != null ? pre.l0 : leaves.length, len0 = len, high0 = high1, put1 = (o, i) => { if (o) own.push([o, i]); };
    while (l < L) { const U = up(p).clone(), wall = 1 - Math.abs(n.dot(U)), in0 = inside(p), high = p.length() - base; const climbing = !m.thing && wall > .45 && high > .1; if (climbing ? high1 > Math.min(wallMax, cap1) : len > Math.min(budget, cap)) break;
      if (climbing && n.dot(U) < -.4) break; if (climbing ? high > reachUp : in0 < 0 && (dry += ds) > .35) break; if (E.length && cutAt(w, E, p) < .03) break; if (S.door(p)) break;
      turn = turn * (climbing ? .86 : .9) + g() * (climbing ? .22 : .36); const sd = V3().crossVectors(n, v); v.addScaledVector(sd, turn * .55);
      const ut = U.clone().addScaledVector(n, -U.dot(n)); if (ut.lengthSq() > .04) { ut.normalize(); v.addScaledVector(ut, (climbing || !m.thing ? .3 : .13) * wall * (climb > 0 ? 1 : -.4)); }
      if (in0 < .3 && !climbing) { const c = m.p.clone().sub(p); c.addScaledVector(n, -c.dot(n)); if (c.lengthSq() > .01) v.addScaledVector(c.normalize(), (.3 - in0) * .28); }
      v.addScaledVector(n, -v.dot(n)); if (v.lengthSq() < 1e-6) v.copy(t1).addScaledVector(n, -t1.dot(n)); v.normalize();
      const from = p.clone().addScaledVector(n, .035 * s); let h = S.cast(from, v, ds * 1.5), nn = null, np = null, nt = null;
      if (h && h.t !== t) { nn = S.side(h.t, v.clone().negate()); np = h.p; nt = h.t;   // something in the way: up it
        const steep = 1 - Math.abs(nn.dot(U)); if (climbing && nn.dot(U) < -.4 && q() < .5) { const back = Math.floor(q() * 5); for (let i = 0; i < back && pts.length > 4; i++) pts.pop(); for (const o of own) if (o[1] > pts.length) o[0].k = 0; break; } if (steep > .6 && !m.thing && (climb <= 0 || wis && inside(h.p) < .3 && !S.src[h.t.s].ground)) break; const nv = U.clone().multiplyScalar(steep > .4 ? 1 : 0).addScaledVector(v, .5 + q() * .5).addScaledVector(V3().crossVectors(nn, U), g() * .8); nv.addScaledVector(nn, -nv.dot(nn)); if (nv.lengthSq() > 1e-4) v.copy(nv.normalize()); }
      else { const aim = from.clone().addScaledVector(v, ds), c = S.closest(aim, .16 * s + .08); if (!c) { if (q() < (wis ? .62 : .4)) hangDown(p, n, t, (wis ? .25 + 2.3 * q() ** 2 : .4 + q() * 1.7) * Math.min(1.6, s), rad * .8, 0); break; }
        np = c.p; nt = c.t; nn = S.side(nt, n);
        if (n.dot(nn) < .6) { const over = v.clone().multiplyScalar(.4).addScaledVector(n, -1); over.addScaledVector(nn, -over.dot(nn)); if (over.lengthSq() > .05) v.copy(over.normalize());   // round an edge
          if (nn.dot(U) < .35 && n.dot(U) > .6 && q() < .22) hangDown(p, nn, t, (.35 + q() * 1.5) * Math.min(1.6, s), rad * .7, 0); } }
      // a wall is often built in layers (plaster over a frame): grow on the outermost one
      { const c = S.cast(np.clone().addScaledVector(nn, .3), TV3.copy(nn).negate(), .297); if (c) { const m2 = S.side(c.t, nn); if (m2.dot(nn) > .85) { np = c.p; nt = c.t; } } }
      // under the ground, or going nowhere: the end
      const uu = np.clone().normalize(); if (!S.src[nt.s].ground && np.length() - w.R < w.hU(uu) - .06 && !(w.cvN || w.dkN)) { if (++idle > 3) break; } if (np.distanceTo(p) < ds * .12) { if (++idle > 4) break; } else idle = Math.max(0, idle - .5);
      if (w.waterOn && S.src[nt.s].ground && w.wetU(uu)) break;
      n = n.clone().lerp(nn, .7).normalize(); if (n.dot(nn) < .3) n.copy(nn); p = np; t = nt; l += ds; if (climbing) high1 += ds; else len += ds; const f = Math.max(0, 1 - l / L); pts.push({p: p.clone(), n: n.clone(), r: rad * (.3 + .7 * f), t});
      const k = .45 + .55 * Math.min(1, f * 2.2); if (q() < (wis ? climbing ? .92 : .42 : .95)) put1(leaf(p, n, v, t, rad, k), pts.length); if (q() < (wis ? climbing ? .36 : .12 : .7)) put1(leaf(p.clone().addScaledVector(V3().crossVectors(n, v), (q() - .5) * .22 * s * Math.min(1, f * 2)), n, v, t, rad, k * .85, false, p), pts.length); if (aut && f > .25) for (let e = 0; e < 2; e++) put1(leaf(p.clone().addScaledVector(V3().crossVectors(n, v), (q() - .5) * .2 * s * Math.min(1, f * 1.6)), n, v, t, rad, k * (.6 + q() * .4), false, p), pts.length);
      if (wis && n.dot(U) < .5 && q() < .17) bunch(p, n, t, v, false);
      if ((nb -= ds) < 0 && depth < 3 && L - l > .3) { nb = (aut ? .16 + q() * .4 : .24 + q() * .55) * s; const a = (q() < .5 ? 1 : -1) * (.45 + q() * .8), b = v.clone().multiplyScalar(Math.cos(a)).addScaledVector(V3().crossVectors(n, v), Math.sin(a)); go({p, n, t}, b.normalize(), (L - l) * (.35 + q() * .5), rad * .62, depth + 1); } }
    const nP0 = pts.length;
    // a stem never ends in a cut: wherever it stopped, its last stretch thins out to a shoot with the smallest leaves
    if (nP0 && !wis) for (const e of [.5, .4]) { const o = pts[nP0 - 1]; put1(leaf(o.p, o.n, v, o.t, rad, e), nP0 - 9); }
    const nP = pts.length, tail = Math.min(10, nP * .6); for (let i = 0; i < nP; i++) { const k = (nP - 1 - i) / tail; if (k < 1) pts[i].r = Math.max(.0035 * s, pts[i].r * (.1 + .9 * k)); } for (const [o, i] of own) { const k = (nP - i) / tail; if (k < 1) o.k *= .62 + .38 * cl(k, 0, 1); }
    const thin = .004 + l * .011 * (wis ? 2 : 1); for (const o of pts) o.r = Math.min(o.r, thin);
    if (!depth && l < (pre && pre.length ? 1.4 : 1.1) * s) { stems.length = nS; leaves.length = Math.min(leaves.length, nL); len = len0 + l * .1; high1 = high0 + l * .1; return; }   // too short to be a plant: gone, side shoots and all
    if (depth && l < .32 * s) { own.forEach(o => { o[0].k = 0; }); return; }   // a crumb of a side shoot
    if (pts.length > 2) { if (!depth && !(pre && pre.length)) { for (let i = 0; i < 7; i++) pts[i] && (pts[i].r *= .1 + .13 * i); pts[0].p.addScaledVector(pts[0].n, -pts[0].r * 2); } stems.push(pts); } };   // a root comes out of the ground or the stone, never a cut end
  for (let k = 0; k < 60 && len < budget; k++) { const o = start(); if (!o) break; const a = q() * 6.2832, v = t1.clone().multiplyScalar(Math.cos(a)).addScaledVector(t2, Math.sin(a)); v.addScaledVector(o.n, -v.dot(o.n)); if (v.lengthSq() < 1e-4) continue; cap = len + budget * .3; cap1 = high1 + wallMax * (wis ? .5 : .2); go(o, v.normalize(), (1.2 + q() * 1.6) * Math.max(1, R0 * .8) + (m.thing ? 0 : climb * q()), (.011 + q() * .013) * s * (wis ? 1.5 : 1), 0); }
  // what stands inside the brush is climbed on purpose: roots all along its foot, not only where a creeping stem happens on it
  const feet = []; if (wallMax) for (let k = 0; k < 320 && high1 < wallMax && leaves.length < maxLeaf - 900 && leaves.length < LEAFMAX - 900; k++) { const o = start(); if (!o) break; const U = up(o.p).clone(), a = q() * 6.2832, v = t1.clone().multiplyScalar(Math.cos(a)).addScaledVector(t2, Math.sin(a)); v.addScaledVector(U, -v.dot(U)).normalize(); const h = S.cast(o.p.clone().addScaledVector(U, .12 + q() * .12 + (k % 3 ? q() * q() * 1.5 : 0)), v, R0 * 1.2); if (!h || inside(h.p) < (wis ? .14 : .05)) continue;
    const n = S.side(h.t, v.clone().negate()); if (Math.abs(n.dot(U)) > (aut ? .75 : .6)) continue; 
    // the stone hangs over its foot: the same stem first rises to it from the ground, wide where it leaves the soil
    if (feet.some(f => f.distanceTo(h.p) < (wis ? k < 40 ? 1.4 : k < 90 ? .8 : .45 : k < 40 ? 1.2 : k < 90 ? .7 : .3) * s)) continue; feet.push(h.p);
    const rad = (aut ? .006 + q() * q() * .018 : .012 + q() * .016) * s * (wis ? 3.1 : 1), dn = S.cast(h.p.clone().addScaledVector(n, .05), U.clone().negate(), 3.5), pre = []; pre.l0 = leaves.length; pre.s0 = stems.length; if (!dn) continue;
    if (dn.d > (aut ? 1.7 : wis ? 2.1 : .45) * Math.max(1, s)) continue; if (dn.d > .06) { const f0 = S.cast(dn.p.clone().addScaledVector(U, .15).addScaledVector(V3().crossVectors(n, U), wis ? (h.p.x * 7.3 % 1) * dn.d * .7 : 0).addScaledVector(n, Math.min(.3, dn.d * .3)), U.clone().negate(), .6); if (!f0 || !S.src[f0.t.s].ground || S.side(f0.t, U).dot(U) < .6) continue; { const kn = Math.max(3, Math.ceil(dn.d / .14)), sw = V3().crossVectors(n, U), f1 = q() * 6; for (let i = 0; i < kn; i++) { const f = i / kn, o = f0.p.clone().lerp(h.p, f).addScaledVector(U, i ? .06 * Math.sin(f * 3.14) * dn.d : -rad * 5).addScaledVector(sw, (Math.sin(f * 5 + f1) * (aut ? .42 : wis ? .24 : .14) + Math.sin(f * 11 + f1 * 2) * .06) * Math.max(.4, dn.d) * Math.sin(f * 3.14)); if (i) { const c = S.closest(o, .6); if (c && !S.src[c.t.s].ground) o.lerp(c.p, ss(cl(f * 2, 0, 1))); } pre.push({p: o, n: n.clone(), r: rad * (1 + (wis ? 1.3 : .7) * (1 - f) ** 3), t: dn.t}); if (i) for (let k = wis ? 1 : -2; k < 3; k++) { const o9 = leaf(o.clone().addScaledVector(sw, (q() - .5) * .17 * s), n, U, dn.t, rad, .5 + q() * .5, false, o); if (o9) o9.low = 1; } }
        for (let e = Math.floor(q() * 2.4) + (wis ? 3 : 1), a0 = q() * 6; e-- > 0;) { const a = a0 + e * 1.5 + q() * 1.3, wd = (q() - .5) * 1.6, d = sw.clone().multiplyScalar(Math.cos(a)).addScaledVector(V3().crossVectors(U, sw), Math.sin(a)).normalize(), l1 = rad * (9 + q() * q() * 16), d2 = V3().crossVectors(U, d), R1 = []; for (let i = 0; i < 13; i++) { const f = i / 12; R1.push({p: f0.p.clone().addScaledVector(d, l1 * f).addScaledVector(d2, l1 * wd * f * f).addScaledVector(U, rad * (2.4 * (1 - f) ** 2.4 - 1 - f * .9)), n: U.clone(), r: rad * (1.1 - .85 * f), t: f0.t, foot: 1}); } stems.push(R1); }   // its roots spread into the soil
        for (let k = 0; k < (wis ? 16 : 12); k++) { const a = q() * 6.28, d = sw.clone().multiplyScalar(Math.cos(a)).addScaledVector(V3().crossVectors(U, sw), Math.sin(a)).normalize(); leaf(f0.p.clone().addScaledVector(d, rad * 1.5 + q() * .16 * s).addScaledVector(U, .02 + q() * .12), U, d, f0.t, rad, .5 + q() * .4, false, f0.p); } } }   // and leaves round its foot
    const b = U.clone().addScaledVector(V3().crossVectors(n, U), g() * .8); b.addScaledVector(n, -b.dot(n)); cap = 1e9; cap1 = high1 + wallMax * (wis ? .5 : .2); go({p: h.p, n, t: h.t}, b.normalize(), climb * (.5 + q() * .8) + .5, rad, 0, pre); }
  return len; }
// one leaf: folded along its rib, its tip bent down, laid like a roof tile over the ones below
function leafGeo(B, S, s, L, md) { if (L.k < .24) return; const {p, n, D} = L, U = p.clone().normalize(), wis = D.id === 'vine:wisteria', aut = D.id === 'vine:autumn', wall = 1 - Math.max(0, n.dot(U));
  const sd = V3().crossVectors(n, L.dir).normalize(), sg = L.z < .5 ? 1 : -1; if (sd.lengthSq() < .1) sd.set(1, 0, 0).addScaledVector(n, -n.x).normalize();
  // which way the tip points: out from the stem and forward; on a wall it hangs
  const tip = sd.clone().multiplyScalar(sg * (.5 + L.z2 * .8) * (wis ? 1 : 1 - .55 * wall)).addScaledVector(L.dir, .2 + L.z3 * .7).addScaledVector(U, -wall * (wis ? .75 : L.hang ? 1.6 : 1.5) - (wis ? .2 : 0)).addScaledVector(n, wis ? wall * (L.z4 * .9 - .1) : 0).normalize();
  const f = n.clone().addScaledVector(U, .25 + .35 * L.z4).addScaledVector(sd, (L.z3 - .5) * (wis ? 1.1 : (.9 - .45 * wall) * (aut ? .55 : 1))).addScaledVector(L.dir, (L.z2 - .5) * (.7 - .35 * wall) * (aut ? .55 : 1)); f.addScaledVector(tip, -f.dot(tip)); if (f.lengthSq() < 1e-4) return; f.normalize(); const x = V3().crossVectors(tip, f).normalize();
  let size = (wis ? .34 + L.z4 * .2 : aut ? .075 + L.z4 ** 2.5 * .21 : .115 + L.z4 * L.z4 * .1) * L.k * L.s, u0, v0, uw, vh, wd = size, ht = size; const c = Math.min(3, Math.floor(L.z3 * 3.35));
  if (wis) { u0 = 640 / 1024; uw = -256 / 1024; v0 = .5; vh = -320 / 1024; if (L.z < .5) { u0 = 384 / 1024; uw = -uw; } wd = size * .8; }
  else { const mix = noise(p.x * .42 + 20, p.y * .42, p.z * .42) + (L.z2 - .5) * .95; u0 = c / 4; uw = .25; vh = .25; v0 = aut && mix > .3 ? .5 : .75; if (aut && v0 === .5) u0 = (mix > .62 ? (L.z3 < .75 ? 0 : 1) : mix > .42 ? 1 + (L.z3 < .5 ? 1 : 0) : 2 + (L.z3 < .3 ? 1 : 0)) / 4; if (L.z4 < .5) { u0 += .25; uw = -.25; } }
  // young leaves light and fresh, old ones dark; the ones under others in the shade
  const age = 1 - L.k, l = (aut ? .76 + L.z * .2 : .62 + L.z * .36) * (.72 + .62 * noise(p.x * 1.6 + 9, p.y * 1.6, p.z * 1.6)), col = wis ? [l * (.75 + .75 * L.z2), l * (.85 + .7 * L.z2), l * .8] : aut && v0 === .5 ? (k => [l * (1.05 - .2 * k), l * (1 - .52 * k), l * (.9 - .2 * k)])(ss(cl((noise(p.x * .7 + 200, p.y * .7, p.z * .7) * .7 + L.z4 * .3 - .4) / .25, 0, 1))) : [l * (.85 + age * .75), l * (.95 + age * .38), l * (.85 + age * .1)];
  const lift = liftOf(L), fold = (wis ? .05 : .1 + L.z * .16) * wd, bend = (.1 + L.z4 * .3) * ht, tilt = L.hang ? 0 : (.1 + .22 * L.z3) * (wall < .3 ? 1.5 : 1), i0 = B.n, q = V3(), N = V3();
  for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) { const a = r / 2, b = k - 1; q.copy(p).addScaledVector(n, lift + tilt * ht * a * (1 - .55 * a)).addScaledVector(tip, a * ht).addScaledVector(x, b * wd / 2).addScaledVector(f, Math.abs(b) * fold - a * a * bend * .55);
    N.copy(f).addScaledVector(x, -b * .35).addScaledVector(tip, a * .3).addScaledVector(n, .5).normalize(); put(B, S, s, q, N); B.uv.push(u0 + uw * cl(k / 2, .008, .992), v0 + vh * cl(a, .008, .992)); const e = r ? 1 : .6; B.col.push(col[0] * e, col[1] * e, col[2] * e); B.gw.push(p.x, p.y, p.z, a * (L.hang ? .03 : .012) * L.s); B.mod.push(md); }
  for (let r = 0; r < 2; r++) for (let k = 0; k < 2; k++) { const a = i0 + r * 3 + k; B.idx.push(a, a + 1, a + 4, a, a + 4, a + 3); } }
// a wisteria flower: two crossed cards of a real one, hanging from the stem (on flat ground it lies there)
function flowerGeo(B, S, s, L, md) { const {p, n} = L, U = p.clone().normalize(), room = p.length() - S.w.R - S.w.hU(U), ht = Math.min((.17 + .95 * L.z ** 2.2) * L.s, room * .56), wd = (.13 + ht * .3) * (.8 + .45 * L.z4), dn = L.flat ? L.dir.clone().addScaledVector(n, .12).normalize() : U.clone().negate().addScaledVector(n, .14 + .1 * L.z2).normalize(), o = p.clone().addScaledVector(n, (L.flat ? .05 : .07 + .1 * L.z3) * L.s), a0 = L.z4 * 3.14, t1 = V3(1, .3, .2); t1.addScaledVector(dn, -t1.dot(dn)).normalize(); const t2 = V3().crossVectors(dn, t1), q = V3(), N = V3(), l = .6 + L.z2 * .5; if (ht < .2 * L.s) return;   // none trails in the grass
  for (let c = 0; c < 2; c++) { const a = a0 + c * 1.45, x = t1.clone().multiplyScalar(Math.cos(a)).addScaledVector(t2, Math.sin(a)), b = V3().crossVectors(x, dn), i0 = B.n, u0 = c * 192 / 1024;
    for (let r = 0; r < 3; r++) for (let k = 0; k < 2; k++) { const v = r / 2; q.copy(o).addScaledVector(dn, v * ht).addScaledVector(x, (k - .5) * wd * (1 - .4 * v * L.z2)).addScaledVector(b, (L.z3 - .5) * .42 * ht * v * v); N.copy(n).addScaledVector(U, .8).normalize(); put(B, S, s, q, N); B.uv.push(u0 + (k ? 191 : 1) / 1024, .5 - .499 * v); { const bud = v * v * L.z4 * .3; B.col.push(l * (1.04 - .16 * L.z3 - .2 * bud), l * (1.02 - .2 * L.z3 + .25 * bud), l * (1.05 - .45 * bud)); }   /* the lowest ones are still in bud */ B.gw.push(p.x, p.y, p.z, v * .05 * L.s); B.mod.push(md); }
    for (let r = 0; r < 2; r++) { const a2 = i0 + r * 2; B.idx.push(a2, a2 + 1, a2 + 3, a2, a2 + 3, a2 + 2); } } }
// a stem has no elbows: its joints are eased; an old wisteria is two strands wound round each other
function stemGeo(get, S, pts, D, strand) { for (let z = 0; z < 4; z++) { const P1 = pts.map(o => o.p); for (let i = 1; i < pts.length - 1; i++) pts[i].p = P1[i].clone().multiplyScalar(.5).addScaledVector(P1[i - 1], .25).addScaledVector(P1[i + 1], .25); }
  if (!strand) for (let i = 1; i < pts.length - 1; i++) { const o = pts[i]; if (!o.n || o.foot) continue; const c = S.closest(o.p, .16); if (c && c.t.s === o.t.s) o.p.copy(c.p); }   // eased, but still on what it climbs
  if (!strand && D.id === 'vine:wisteria' && pts[0].r > .02 && !pts[0].foot) { const x = V3(), y = V3(), t = V3(), two = pts.map((o, i) => { const z = pts[Math.min(pts.length - 1, i + 1)]; if (z !== o) t.subVectors(z.p, o.p).normalize(); x.copy(o.n || o.p).normalize(); x.addScaledVector(t, -x.dot(t)).normalize(); y.crossVectors(t, x); const a = i * .62, l = o.r * .85; return Object.assign({}, o, {p: o.p.clone().addScaledVector(x, Math.cos(a) * l).addScaledVector(y, Math.sin(a) * l), r: o.r * .72}); }); stemGeo(get, S, two, D, true); pts.forEach(o => { o.r *= .82; }); }
  const K = pts[0].foot ? 9 : pts[0].r > .02 ? 8 : pts[0].r > .01 ? 6 : 5, wis = D.id === 'vine:wisteria'; let prev = null; const x = V3(), y = V3(), t = V3(), q = V3(), N = V3();
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[Math.min(pts.length - 1, i + 1)], z = pts[Math.max(0, i - 1)]; t.subVectors(b.p, z.p); if (t.lengthSq() < 1e-10) continue; t.normalize(); x.copy(a.n || a.p.clone().normalize()); x.addScaledVector(t, -x.dot(t)); if (x.lengthSq() < 1e-5) x.set(t.y, t.z, -t.x).addScaledVector(t, -(t.y * t.x + t.z * t.y - t.x * t.z)); x.normalize(); y.crossVectors(t, x);
    const src = S.src[a.t.s], B = get(a.t.s), md = modOf(src, a.t), l = .55 + .45 * noise(a.p.x * 6, a.p.y * 6, a.p.z * 6), ring = {B, i: B.n, x: x.clone(), y: y.clone(), p: a}; const thin = cl(a.r / .016, 0, 1), c = [(.29 + .1 * (1 - thin)) * l, (.24 + .15 * (1 - thin)) * l, (.16 + .02 * (1 - thin)) * l];
    const lay = (R, a2) => { for (let k = 0; k < K; k++) { const f = k / K * 6.2832; N.copy(R.x).multiplyScalar(Math.cos(f)).addScaledVector(R.y, Math.sin(f)); const w2 = a2.r * (.8 + .4 * noise(a2.p.x * 9, a2.p.y * 9, a2.p.z * 9)); q.copy(a2.p).addScaledVector(R.x, a2.r * 1.05 + .006).addScaledVector(N, w2); put(B, S, src, q, N); B.col.push(c[0], c[1], c[2]); B.mod.push(md); } };
    if (prev && prev.B !== B) { const k = B.n; lay(prev, prev.p); prev = {B, i: k, x: prev.x, y: prev.y, p: prev.p}; ring.i = B.n; }   // on to the next thing: the joint belongs to both
    lay(ring, a); if (prev) for (let k = 0; k < K; k++) { const k2 = (k + 1) % K; B.idx.push(prev.i + k, prev.i + k2, ring.i + k, prev.i + k2, ring.i + k2, ring.i + k); } prev = ring; } }
const liftOf = L => (.012 + L.z2 * .05 + (L.hang ? 0 : .015)) * L.s;
// the stalk of a leaf that stands beside its stem
function stalkGeo(get, S, L) { const a = L.on.p, l = a.distanceTo(L.p); const up = liftOf(L); if (l < .025) return; const s = S.src[L.t.s], B = get(L.t.s), md = modOf(s, L.t), n = L.n, t = V3().subVectors(L.p, a), x = V3().crossVectors(t, n); if (x.lengthSq() < 1e-6) x.crossVectors(L.dir, n); if (x.lengthSq() < 1e-6) return; x.normalize(); const q = V3(), i0 = B.n, r = .0026 * L.s, col = L.D.id === 'vine:autumn' ? [.27, .13, .08] : [.24, .28, .13];
  [[a, L.on.r], [V3().addVectors(a, L.p).multiplyScalar(.5).addScaledVector(x, (L.z3 - .5) * l * .22), L.on.r * .5 + up * .7 + l * .2], [L.p, up]].forEach(([p, h], i) => { for (let k = 0; k < 3; k++) { q.copy(p).addScaledVector(n, h + (k === 1 ? r : -r * .6)).addScaledVector(x, (k - 1) * r); put(B, S, s, q, k === 1 ? n : V3().copy(n).addScaledVector(x, k - 1).normalize()); B.col.push(...col); B.mod.push(md); } });
  for (let i = 0; i < 2; i++) for (let k = 0; k < 3; k++) { const e = (k + 1) % 3, u = i0 + i * 3; B.idx.push(u + k, u + k + 3, u + e, u + e, u + k + 3, u + e + 3); } }
function plant(w, S, marks, L) { const O = {leaves: [], stems: []}, made = []; marks.forEach(m => { m.E = erasers(w, L, m.i);
    // marks of one stroke overlap: they share the ground between them
    m.share = 0; for (const o of marks) { const k = 1 - o.p.distanceTo(m.p) / (o.r + m.r); if (k > 0) m.share += Math.min(1, k * 1.1); } m.share = Math.max(1, m.share); });
  const D = marks[0].D, cards = new Map(), wood = new Map(), get = M => i => { let b = M.get(i); if (!b) M.set(i, b = new Bucket()); return b; };
  for (const m of marks) vines(w, S, m, O); const c = get(cards), k = get(wood);
  // nothing floats: a leaf without a stem at its foot is dropped, one beside its stem gets a stalk
  const G = new Map(), GC = .12, gx = (x, y, z) => x + ',' + y + ',' + z; for (const p of O.stems) for (const o of p) { const K = gx(Math.floor(o.p.x / GC), Math.floor(o.p.y / GC), Math.floor(o.p.z / GC)); let q = G.get(K); if (!q) G.set(K, q = []); q.push(o); }
  const held = l => { const X = Math.floor(l.at.x / GC), Y = Math.floor(l.at.y / GC), Z = Math.floor(l.at.z / GC); let b = null, m = (.115 * Math.max(1, l.s)) ** 2; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let e = -1; e < 2; e++) { const q = G.get(gx(X + i, Y + j, Z + e)); if (q) for (const o of q) { const d = o.p.distanceToSquared(l.at); if (d < m) { m = d; b = o; } } } return b; };
  // grown behind a door or a second layer of wall: only its tip would stick out
  const cn = V3(), covered = l => { if (l.fl || l.hang || S.src[l.t.s].ground) return false; const h = S.cast(cn.copy(l.p).addScaledVector(l.n, .35), l.n.clone().negate(), .335); return !!h && h.t !== l.t && cn.subVectors(h.p, l.p).dot(l.t.n) * (l.t.n.dot(l.n) < 0 ? -1 : 1) > .03; };
  { const n0ok = l => !(l.n.dot(TV.copy(l.p).normalize()) < -.3), near = (l, r) => { let n = 0; for (const o of O.leaves) if (!o.fl && Math.abs(o.p.x - l.p.x) < r && Math.abs(o.p.y - l.p.y) < r && Math.abs(o.p.z - l.p.z) < r && ++n > 20) return true; return false; }; O.leaves = O.leaves.filter(l => l.fl ? noise(l.at.x * 1.3 + 60, l.at.y * .5, l.at.z * 1.3) > .3 : !(l.hang && D.id === 'vine:wisteria' && l.z < .4)).filter(l => !l.fl || n0ok(l) && near(l, .55) && O.leaves.reduce((n, o) => n + (o.fl && o.p.distanceToSquared(l.p) < .3 ? 1 : 0), 0) > 3); }   // no flowers on a stray twig
  O.leaves = O.leaves.filter(l => (l.fl || l.hang || l.n.dot(TV.copy(l.p).normalize()) > (D.id === 'vine:wisteria' ? -.3 : -.6)) && (l.low || S.src[l.t.s].ground || D.id === 'vine:wisteria' || l.z3 > .55 || l.k < .7 || noise(l.p.x * 1.9 + 70, l.p.y * 1.9, l.p.z * 1.9) > (D.id === 'vine:ivy' ? .42 : .44)) && !covered(l) && (l.on = held(l))); for (const l of O.leaves) if (!l.fl && l.k >= .24) stalkGeo(k, S, l);
  for (const l of O.leaves) { const s = S.src[l.t.s]; (l.fl ? flowerGeo : leafGeo)(c(l.t.s), S, s, l, modOf(s, l.t)); } for (const p of O.stems) stemGeo(k, S, p, D);
  for (const [i, B] of cards) { const m = finish(w, S.src[i], B, cardMat(w, 'vines')); if (m) { m.userData.cards = 1; made.push(m); } } for (const [i, B] of wood) { const m = finish(w, S.src[i], B, stemMat(w)); if (m) made.push(m); }
  w._growStat = {leaves: O.leaves.length, stems: O.stems.length}; return made; }

/* ---------------------------------------------------------------- the whole planet's growth, from the dab list */
function drop(w, only) { const keep = []; (w._growth || []).forEach(m => { if (only && !only(m)) { keep.push(m); return; } if (m.parent) m.parent.remove(m); m.geometry.dispose(); const i = w.geos.indexOf(m.geometry); if (i >= 0) w.geos.splice(i, 1); }); w._growth = keep; }
const groupOf = d => d.a + '|' + (BY[d.a].grow === 'moss' ? d.s || 100 : '');
function build(w, L0, only) { if (!P || typeof document === 'undefined') return; const L = dabsOf(w, L0), Q = new Map();
  drop(w, only ? m => m.userData.grp === only : null); L.forEach((d, i) => { if (!is(d)) return; const k = groupOf(d); if (only && k !== only) return; w._dkTo = null; const m = mark(w, d); m.i = i; let q = Q.get(k); if (!q) Q.set(k, q = []); q.push(m); });
  // the order they were first painted in: later moss lies over earlier
  const order = []; L.forEach(d => { if (is(d) && BY[d.a].grow === 'moss') { const k = groupOf(d); if (!order.includes(k)) order.push(k); } });
  for (const [k, marks] of Q) { const vine = marks[0].D.grow === 'vine', S = new Surf(w, marks.map(m => ({p: m.p, r: (vine ? m.r * 1.35 + (m.thing ? .5 : Math.max(.5, m.d.h == null ? m.D.h : m.d.h) * 1.2) : m.r * 1.35) + .3})));
    try { const made = vine ? plant(w, S, marks, L) : coat(w, S, marks, L, Math.min(5, order.indexOf(k))); made.forEach(m => { m.userData.grp = k; }); } catch (e) { console.error('PB3 growth', k, e); } } }

if (P) { P.surfaceTop = function (u) { return this.hTopU && this.cvN ? this.hTopU(u) : this.hU(u); };
  // a crater, trench or fissure takes what grows there with it (else it would float over the hole), and gives it back when it fills in
  const hide = P._hideCover, show = P._showCover;
  P._hideCover = function (g, hl, wd) { const out = hide.apply(this, arguments), GM = (this._growth || []).filter(m => m.parent === this.root); if (!GM.length) return out; const qi = g.quaternion.clone().invert(), v = V3(), rec = [];
    for (const m of GM) { const bs = m.geometry.boundingSphere, pos = m.geometry.attributes.position, ix = m.geometry.index; if (bs.center.distanceTo(g.position) > bs.radius + hl + wd * 1.5) continue; const H = m.userData.hid || (m.userData.hid = new Uint8Array(ix.count / 3)), K = m.userData.idx || (m.userData.idx = ix.array.slice()), mine = [];
      for (let i = 0; i < H.length; i++) { const a = K[i * 3]; v.fromBufferAttribute(pos, a).sub(g.position).applyQuaternion(qi); if (Math.abs(v.y) > 6 || Math.hypot(Math.max(0, Math.abs(v.x) - hl), v.z) > wd * 1.45) continue; if (H[i]++ === 0) ix.array[i * 3] = ix.array[i * 3 + 1] = ix.array[i * 3 + 2] = a; mine.push(i); }
      if (mine.length) { ix.needsUpdate = true; rec.push([m, mine]); } }
    if (rec.length) out.growth = rec; return out; };
  P._showCover = function (list) { show.apply(this, arguments); if (list && list.growth) for (const [m, mine] of list.growth) { const {hid, idx} = m.userData, a = m.geometry.index.array; for (const i of mine) if (--hid[i] === 0) { a[i * 3] = idx[i * 3]; a[i * 3 + 1] = idx[i * 3 + 1]; a[i * 3 + 2] = idx[i * 3 + 2]; } m.geometry.index.needsUpdate = true; } }; }

/* ---------------------------------------------------------------- for the page */
// what the pointer is on when that is a thing in front of the ground: {p (scene), l, y, e} (js/assetpaint.js)
function aim(w, ray, far) { let best = null; const T = []; for (const it of w.items) if (!it.dead && it.mesh.visible) it.mesh.traverse(o => { if (solidMesh(o)) T.push(o); });
  for (const h of ray.intersectObjects(T, false)) { if (h.distance > far - .02) break; best = h; break; } if (!best) return null;
  const nr = best.face.normal.clone().transformDirection(best.object.matrixWorld); if (nr.dot(ray.ray.direction) > 0) nr.negate(); const n = nr.clone().transformDirection(w.root.matrixWorld.clone().invert()), q = w.root.worldToLocal(best.point.clone());
  return {p: best.point.clone(), n: nr, u: q.clone().normalize(), l: +(q.length() - w.R).toFixed(3), y: +Math.atan2(n.z, n.x).toFixed(3), e: +Math.asin(cl(n.y, -1, 1)).toFixed(3)}; }
// the picture of a tile: a stone with this moss on it, or a wall with this vine; null until the scans are in
function icon(id, SZ) { const D = BY[id], k = D.grow === 'moss' ? D.pic : 'vines', im = (TEX[k] || (tex(k), TEX[k])).img; if (!im) return null; const c = document.createElement('canvas'); c.width = c.height = SZ; const x = c.getContext('2d'), z = SZ / 160, r = rng(id.length * 71 + 5); x.scale(z, z);
  if (D.grow === 'moss') { x.fillStyle = '#7d7a76'; x.beginPath(); x.ellipse(80, 98, 70, 44, 0, 0, 7); x.fill(); x.fillStyle = 'rgba(0,0,0,.28)'; x.beginPath(); x.ellipse(80, 118, 66, 26, 0, 0, 7); x.fill(); x.save(); x.beginPath(); for (let i = 0; i <= 90; i++) { const a = i / 90 * 6.2832, q = 1 + (r() - .5) * .16; x.lineTo(80 + Math.cos(a) * 66 * q, 82 + Math.sin(a) * 38 * q); } x.closePath(); x.clip(); x.filter = 'brightness(1.6)'; x.drawImage(im, 0, 0, 420, 420, 8, 22, 144, 120); x.filter = 'none'; const g = x.createLinearGradient(0, 40, 0, 125); g.addColorStop(0, 'rgba(255,255,200,.18)'); g.addColorStop(1, 'rgba(0,10,0,.55)'); x.fillStyle = g; x.fillRect(0, 0, 160, 160); x.restore(); return c.toDataURL('image/png'); }
  x.fillStyle = '#a89d90'; x.fillRect(10, 10, 140, 140); x.strokeStyle = 'rgba(70,60,55,.45)'; x.lineWidth = 2; for (let j = 0; j < 7; j++) { x.strokeRect(10, 10 + j * 20, 140, 20); for (let i = 0; i < 5; i++) { x.beginPath(); x.moveTo(10 + (i + (j % 2) * .5) * 35, 10 + j * 20); x.lineTo(10 + (i + (j % 2) * .5) * 35, 30 + j * 20); x.stroke(); } }
  x.save(); x.beginPath(); x.rect(4, 4, 152, 152); x.clip(); const wis = id === 'vine:wisteria'; for (let s = 0; s < 6; s++) { let px = 20 + s * 24, py = 156, a = -1.57; x.strokeStyle = '#4a3a28'; x.lineWidth = 2.4; for (let k = 0; k < 24; k++) { const nx = px + Math.cos(a) * 6, ny = py + Math.sin(a) * 6; if (ny < 12 + s % 3 * 14) break; x.beginPath(); x.moveTo(px, py); x.lineTo(nx, ny); x.stroke(); px = nx; py = ny; a += (r() - .5) * .7; a = a * .85 - 1.57 * .15;
      for (let l = 0; l < (wis ? 1 : 2); l++) { x.save(); x.translate(px + (r() - .5) * 14, py + (r() - .5) * 8); x.rotate(Math.PI + (r() - .5) * 1.8); const q = 15 + r() * 9; x.filter = 'brightness(' + (1.1 + r() * .5) + ')'; if (wis) { x.rotate(Math.PI); if (r() < .35) x.drawImage(im, (r() < .5 ? 0 : 192), 512, 192, 512, -7, 0, 16, 44); else x.drawImage(im, 384, 512, 256, 320, -12, 0, 24, 30); } else x.drawImage(im, 256 * Math.floor(r() * 4), id === 'vine:autumn' && r() < .8 ? 256 : 0, 256, 256, -q / 2, -q, q, q); x.restore(); } } }
  x.restore(); return c.toDataURL('image/png'); }
const need = d => BY[d.id].grow === 'moss' ? BY[d.id].pic : 'vines';
return {ASSETS, is, build, drop, aim, icon, groupOf, tex, need, sources, Surf, mark, noise};
})();
if (typeof window !== 'undefined') window.Growth3D = Growth3D;

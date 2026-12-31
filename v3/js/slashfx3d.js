'use strict';
/* Weapon swing slash STYLES (Daniel 2026-12-05: "update the weapon swing slash to have unique kinds of slash effects ...
   when I say slash fx I'm talking about motion ... look what happens when characters swing their weapons [Kingdom
   Hearts, Zenless Zone Zero, Wuthering Waves], FX occur, not the same, not elements, motion fx"; impact FX are a
   different thing and are not touched here).
   swing3d.style picks how a stroke's trail is SHAPED and MOVES; the samples are the same as the plain band (fx3d.js
   Runner.swingStep lays them from the real held weapon), the hitbox / damage / copies / colours are unchanged.
     band       the original crescent band (eblade3d.js SwingStroke)
     layered    three sheets peel apart: a wide soft under-sheet that hangs longest, the colour band, a razor core that
                dies first; the under-sheet's tail frays; streak sparks thrown off the tip that shrink to dots
     strands    a fan of 5 thin lines across the blade, each with its own lag and length (outer longest): the swing
                reads as a bundle of cuts
     smear      an anime smear frame: one fat crescent that is needle-thin at BOTH ends and fattest mid-arc, cel bands
                across it, two ink speed slits through the body
     ring       a spin closes the arc: a stroke that turns >= 240 deg becomes a full ring that keeps spinning and flies
                outward; a shorter one is thrown outward from the pivot and thins as it goes
     fan        the whole swept area (hilt to tip) flashes as a translucent sheet with radial speed streaks and a bright
                rim, wiping away from where the swing started
     angular    the arc rebuilt as straight sharp blade-shaped chords with gaps between them, re-cut every 2 frames while
                the swing is live (edgy, never twice the same)
     streak     a thin arc, then the cut keeps going: when the swing stops a needle streak shoots several metres on along
                the last direction (and a short one backward), hangs, then collapses toward its far tip
     wake       manga motion lines: 11 thin lines at different radii and lengths (ink / colour / white) that spread
                apart as they fade
     curl       a whip crescent whose tail rolls up into a tightening spiral as it fades
     stepped    limited animation "on threes": the slash is redrawn as a fresh held drawing every 50 ms (each a little
                different), the last drawing left as a ghost behind it
   build(style, M, S): M = SlashMesh (the builder), S = {E: entries oldest -> newest {O outer edge, I inner edge, G grip,
   R radial out (unit), N swing-plane normal (unit), w band width m, t ms, age ms}, now, endT (ms, -1 = still swinging),
   lag, trail (ms), look {col, core, shade, ink, pale (THREE.Color), coreW, alpha}, seed, T = the style's traits (traits())}. */
(function (G) {
const THREE = G.THREE;
const STYLES = ['band', 'layered', 'strands', 'smear', 'ring', 'fan', 'angular', 'streak', 'wake', 'curl', 'stepped'];
const NAMES = {band: 'Band (plain crescent)', layered: 'Layered sweep (three sheets peel apart, tip sparks)', strands: 'Strand fan (bundle of thin cuts)',
  smear: 'Smear frame (needle ends, fat middle)', ring: 'Spin ring (closes and flies outward)', fan: 'Swept sheet (whole arc flashes, radial streaks)',
  angular: 'Angular cut (sharp chords, re-cut every frame)', streak: 'Overshoot streak (the cut shoots on past the swing)',
  wake: 'Motion lines (manga speed lines spreading)', curl: 'Whip curl (tail rolls into a spiral)', stepped: 'Held frames (redrawn on threes)'};
// how long after a stroke's last sample its style keeps drawing (ms, on top of lag + trail); styles with timing traits: extraMs
const EXTRA = {band: 0, layered: 220, strands: 120, smear: 0, ring: 380, fan: 0, angular: 0, streak: 480, wake: 160, curl: 260, stepped: 60};
const EXTRA_FN = {};
/* Style traits (Daniel 2026-12-06: "configure the unique traits of each of them. ie. overshoot, whether the overshoot fx
   lines go both ways or either way, how long the overshoot is etc"). swing3d.traits[style] = {key: value}; every key
   missing = its default here (= the look each style had before). Rows: {k, l, t: rng | sel | chk, min, max, step, d, o, h} (+ w / s from WHEN / RELAY below).
   FX Studio 3D shows the picked style's rows under "Slash style"; copies drawing a style read the original's traits. */
const rng = (k, l, min, max, step, d, h) => ({k, l, t: 'rng', min, max, step, d, h});
const TRAITS = {
  band: [
    rng('taper', 'Tail taper', 0, 3, 0.05, 0.6, 'How fast the band thins toward its tail: 0 = full width to the end, higher = thins sooner'),
    {k: 'fade', l: 'Fade', t: 'sel', d: 'stepped', o: [['stepped', 'stepped (cel: three steps)'], ['smooth', 'smooth']]},
    rng('shade_at_pct', 'Inner shade starts at (%)', 0, 100, 1, 72, 'Across the band from the outer edge: where the darker inner band begins (100 = none)'),
    rng('ink_m', 'Ink outline (m)', 0, 0.1, 0.002, 0, 'A dark cel outline round the band (0 = none)')],
  layered: [
    rng('under_len_pct', 'Under-sheet lasts (%)', 10, 400, 5, 145, 'The wide soft sheet underneath: how long it hangs, % of Lasts'),
    rng('under_w_pct', 'Under-sheet width (%)', 0, 400, 5, 160, '% of the band width (0 = no under-sheet)'),
    rng('under_alpha_pct', 'Under-sheet opacity (%)', 0, 100, 1, 55),
    rng('core_len_pct', 'Core lasts (%)', 0, 200, 5, 55, 'The razor core on the edge dies first: % of Lasts (0 = no core)'),
    {k: 'fray', l: 'Frayed tail', t: 'chk', d: true, h: 'The under-sheet\'s tail breaks up unevenly'},
    rng('fray_from_pct', 'Fray from (%)', 0, 100, 1, 45, 'Along the sheet from the blade (0) to its tail (100): where the fraying starts'),
    rng('sparks_pct', 'Tip sparks (%)', 0, 100, 1, 20, 'Chance each sample throws a spark streak off the edge (0 = none)'),
    rng('spark_speed', 'Spark speed (m/s)', 0, 40, 0.5, 9.5, 'Average; each spark is seeded a little faster / slower'),
    rng('spark_life_ms', 'Spark life (ms)', 30, 1500, 10, 300),
    rng('spark_len_m', 'Spark length (m)', 0, 2, 0.02, 0.46, 'Streak length when thrown; it shrinks to a dot'),
    rng('spark_gravity', 'Spark drop', 0, 20, 0.1, 2.5, 'How fast sparks fall (0 = fly straight)')],
  strands: [
    rng('count', 'Strands', 1, 12, 1, 5),
    rng('inner_pct', 'Innermost strand at (% of the blade)', 0, 100, 1, 56, 'The outer strand sits on the edge; the rest spread down the blade to here'),
    rng('bunch_pct', 'Bunch toward the edge (%)', 0, 200, 5, 60, 'Pulls the inner strands toward the edge'),
    rng('len_outer_pct', 'Outer strand lasts (%)', 5, 400, 5, 135, '% of Lasts'),
    rng('len_inner_pct', 'Inner strand lasts (%)', 5, 400, 5, 62, '% of Lasts; strands in between step evenly'),
    rng('stagger_ms', 'Stagger (ms)', 0, 300, 2, 54, 'The innermost strand starts this long behind the outer one'),
    rng('width_pct', 'Strand width (%)', 0, 400, 5, 100)],
  smear: [
    rng('fat_pct', 'Fatness (%)', 10, 500, 5, 175, 'Widest point, % of the band width'),
    rng('needle', 'Needle ends', 0.1, 3, 0.05, 0.65, 'Higher = longer, sharper needle ends and a narrower fat part'),
    rng('slits', 'Speed slits', 0, 5, 1, 2, 'Ink slits through the body'),
    rng('slit_w_pct', 'Slit width (%)', 0, 400, 5, 100),
    rng('ink_m', 'Ink outline (m)', 0, 0.1, 0.002, 0.024)],
  ring: [
    {k: 'mode', l: 'Closes into a ring', t: 'sel', d: 'auto', o: [['auto', 'when the swing turns far enough'], ['always', 'always'], ['never', 'never (always thrown as an arc)']]},
    rng('close_deg', 'Turn that closes it (°)', 30, 360, 5, 240, 'A swing that turns at least this far becomes a full ring'),
    rng('fly_ms', 'Flies out for (ms)', 50, 2000, 10, 360, 'After the swing ends: how long it flies out before it is gone'),
    rng('grow_pct', 'Ring grows (%)', 0, 400, 5, 75, 'How much bigger the ring gets as it flies'),
    rng('throw_pct', 'Arc thrown out (%)', 0, 400, 5, 60, 'An open arc (not closed) is thrown outward from the pivot this much'),
    rng('spin_deg', 'Ring spin (°)', -1440, 1440, 5, 126.05, 'How far the ring keeps turning while it flies (negative = against the swing)'),
    rng('thin_pct', 'Thins as it flies (%)', 0, 100, 1, 75),
    rng('len_pct', 'Arc length (%)', 10, 400, 5, 160, 'How much of the swing makes the ring / arc, % of Lasts')],
  fan: [
    rng('inner_pct', 'Sheet starts at (% of the blade)', 0, 100, 1, 22, 'Where the swept sheet starts from the hilt'),
    rng('flash_ms', 'Flash (ms)', 0, 500, 5, 60, 'Each fresh part flashes white this long'),
    rng('sheet_alpha_pct', 'Sheet opacity (%)', 0, 300, 5, 100),
    rng('rim_w_pct', 'Rim width (%)', 0, 400, 5, 100),
    rng('streaks_pct', 'Radial streaks (%)', 0, 100, 1, 30, 'Chance each sample draws a radial streak (0 = none)'),
    rng('streak_len_m', 'Streaks reach past the edge (m)', 0, 2, 0.02, 0.3)],
  angular: [
    rng('chord_m', 'Shard length (m)', 0.1, 3, 0.05, 0.55, 'The arc is cut into straight shards about this long'),
    rng('max_shards', 'Most shards', 1, 16, 1, 7),
    rng('gap_pct', 'Gap between shards (%)', 0, 45, 1, 7),
    rng('jitter_pct', 'Jitter (%)', 0, 300, 5, 100, 'How unevenly the shards are cut and placed'),
    rng('width_pct', 'Shard width (%)', 0, 400, 5, 105),
    rng('width_var_pct', 'Width variety (%)', 0, 100, 1, 60),
    rng('recut_ms', 'Re-cut every (ms)', 16, 500, 1, 33, 'While the swing is live the shards are cut anew this often')],
  streak: [
    {k: 'dir', l: 'Overshoot goes', t: 'sel', d: 'both', o: [['both', 'both ways (on past the end + back past the start)'], ['forward', 'forward only (on past the end)'], ['back', 'back only (past where the swing began)']],
      h: 'Which ends of the swing the overshoot streaks shoot out of'},
    rng('len_m', 'Overshoot length (m)', 0, 20, 0.1, 0, 'How far the forward streak shoots. 0 = auto: 1.2 x the swing\'s arc, 1.8-5 m'),
    rng('back_pct', 'Back streak length (%)', 0, 300, 5, 38, '% of the forward length'),
    rng('back_delay_ms', 'Back streak delay (ms)', 0, 500, 5, 40, 'The back streak starts this long after the forward one'),
    rng('lines', 'Lines per end', 1, 9, 1, 1, 'More than 1 = a fan of overshoot lines'),
    rng('spread_deg', 'Fan spread (°)', 0, 90, 1, 14, 'The angle the lines fan across'),
    {k: 'fan_in', l: 'Fan', t: 'sel', d: 'plane', o: [['plane', 'in the swing plane'], ['across', 'across the swing plane']]},
    rng('len_jit_pct', 'Line length variety (%)', 0, 100, 1, 25, 'The side lines are seeded up to this much shorter'),
    rng('bend_pct', 'Follows the arc\'s curve (%)', -200, 200, 5, 0, '0 = straight along the last direction; 100 = keeps bending like the swing; negative bends the other way'),
    rng('shoot_ms', 'Shoots out in (ms)', 0, 500, 5, 70, 'How fast it reaches full length'),
    rng('hold_ms', 'Hangs (ms)', 0, 2000, 10, 150, 'From the swing ending until it starts to collapse'),
    rng('collapse_ms', 'Collapses over (ms)', 10, 2000, 10, 270),
    {k: 'collapse', l: 'Collapses', t: 'sel', d: 'forward', o: [['forward', 'toward its far tip'], ['back', 'back into the swing'], ['fade', 'fades where it is']]},
    rng('width_pct', 'Streak width (%)', 0, 500, 5, 100),
    rng('arc_w_pct', 'Arc width (%)', 0, 300, 5, 45, 'The thin arc drawn during the swing, % of the band width (0 = streaks only)')],
  wake: [
    rng('count', 'Lines', 1, 30, 1, 11),
    rng('reach_min_pct', 'Innermost line at (% of the blade)', 0, 200, 1, 40),
    rng('reach_max_pct', 'Outermost line at (% of the blade)', 0, 300, 1, 118),
    rng('spread_pct', 'Spread apart (%)', 0, 500, 5, 100, 'How far apart the lines drift as they fade'),
    rng('drift_pct', 'Drift off the plane (%)', 0, 500, 5, 100),
    rng('len_min_pct', 'Shortest line lasts (%)', 5, 400, 5, 45, '% of Lasts'),
    rng('len_max_pct', 'Longest line lasts (%)', 5, 400, 5, 140, '% of Lasts'),
    rng('lag_ms', 'Most stagger (ms)', 0, 400, 5, 70),
    rng('width_pct', 'Line width (%)', 0, 500, 5, 100)],
  curl: [
    rng('turns', 'Curl turns', 0, 5, 0.05, 1.2, 'How far the tail rolls up'),
    rng('tighten_pct', 'Tightens after the swing (%)', 0, 300, 5, 50),
    rng('from_pct', 'Curl starts at (%)', 0, 95, 1, 35, 'Along the trail from the blade (0) to its tail (100)'),
    rng('shrink_pct', 'Tail shrinks (%)', 0, 95, 1, 55, 'How much the curled part draws in'),
    {k: 'spin', l: 'Curls', t: 'sel', d: 'auto', o: [['auto', 'with the swing'], ['flip', 'against the swing']]},
    rng('width_pct', 'Width (%)', 0, 400, 5, 110),
    rng('len_pct', 'Trail length (%)', 10, 400, 5, 125, '% of Lasts'),
    rng('fade_ms', 'Fades after the swing (ms)', 30, 2000, 10, 260)],
  stepped: [
    rng('hold_ms', 'Each drawing holds (ms)', 16, 300, 1, 50, '50 = on threes at 60 fps; 33 = on twos'),
    {k: 'ghost', l: 'Ghost of the last drawing', t: 'chk', d: true},
    rng('ghost_alpha_pct', 'Ghost opacity (%)', 0, 100, 1, 32),
    rng('width_var_pct', 'Width variety (%)', 0, 200, 5, 50, 'How different each drawing\'s width is'),
    rng('push_m', 'Position variety (m)', 0, 1, 0.01, 0.12, 'How far each drawing is shifted in / out'),
    rng('ink_m', 'Ink outline (m)', 0, 0.1, 0.002, 0.026)]
};
/* rows shown only when they apply (w(T) on the style's current traits), and the rows that change that (s: the panel
   re-lays when one is changed) */
const WHEN = {
  layered: {fray_from_pct: T => T.fray, spark_speed: T => T.sparks_pct > 0, spark_life_ms: T => T.sparks_pct > 0, spark_len_m: T => T.sparks_pct > 0, spark_gravity: T => T.sparks_pct > 0},
  smear: {slit_w_pct: T => T.slits > 0},
  ring: {close_deg: T => T.mode === 'auto'},
  fan: {streak_len_m: T => T.streaks_pct > 0},
  streak: {back_pct: T => T.dir !== 'forward', back_delay_ms: T => T.dir !== 'forward', spread_deg: T => T.lines > 1, fan_in: T => T.lines > 1, len_jit_pct: T => T.lines > 1},
  stepped: {ghost_alpha_pct: T => T.ghost}};
const RELAY = {layered: ['fray', 'sparks_pct'], smear: ['slits'], ring: ['mode'], fan: ['streaks_pct'], streak: ['dir', 'lines'], stepped: ['ghost']};
for (const st in TRAITS) for (const r of TRAITS[st]) { if (WHEN[st] && WHEN[st][r.k]) r.w = WHEN[st][r.k]; if (RELAY[st] && RELAY[st].indexOf(r.k) >= 0) r.s = true; }
// a style's traits: raw (swing3d.traits[style]) over the defaults, numbers clamped to their rows, options checked
function traits(style, raw) {
  const rows = TRAITS[style] || [], src = raw && typeof raw === 'object' ? raw[style] || {} : {}, T = {};
  for (const r of rows) {
    const v = src[r.k];
    if (r.t === 'rng') { const n = +v; T[r.k] = v === undefined || v === '' || !isFinite(n) ? r.d : Math.max(r.min, Math.min(r.max, n)); }
    else if (r.t === 'chk') T[r.k] = v === undefined ? r.d : !!v;
    else T[r.k] = r.o.some(o => o[0] === v) ? v : r.d;
  }
  return T;
}
// how long a stroke of this style keeps drawing past its last sample (ms, on top of lag + trail); trail = the stroke's Lasts
function extraMs(style, T, trail) {
  T = T || traits(style); trail = +trail || 0;
  const longer = pct => Math.max(0, trail * (pct / 100 - 1));   // parts that hang longer than Lasts keep their samples
  if (style === 'streak') return (T.dir === 'forward' ? 0 : T.back_delay_ms) + T.hold_ms + T.collapse_ms + 30;
  if (style === 'ring') return T.fly_ms + 20 + longer(T.len_pct);
  if (style === 'curl') return T.fade_ms + longer(T.len_pct);
  if (style === 'stepped') return T.hold_ms + 10;
  if (style === 'layered') return Math.max(EXTRA.layered, T.spark_life_ms * 0.75, longer(Math.max(T.under_len_pct, T.core_len_pct)));
  if (style === 'wake') return T.lag_ms + 90 + longer(T.len_max_pct);
  if (style === 'strands') return T.stagger_ms + 66 + longer(Math.max(T.len_outer_pct, T.len_inner_pct));
  return EXTRA_FN[style] ? EXTRA_FN[style](T, trail) : EXTRA[style] || 0;
}
/* Hit reach (Doodo 2026-12-12, Blademaster's Form 1 normal "extended its range significantly but it doesn't hit"): a
   style that draws past the edge band toward the hilt (fan = the whole swept sheet from inner_pct of the blade; strands =
   the innermost strand at inner_pct) hits where it is drawn, not only in the band. Returns the fraction of grip -> outer
   edge the drawn shape starts at, or -1 = the plain band (fx3d.js swingHits). */
function hitInner(style, T) {
  if (style !== 'fan' && style !== 'strands') return -1;
  T = T || traits(style); return cl(T.inner_pct / 100, 0, 1);
}
const MAXV = 16000, MAXI = 48000;
const BEND_GLSL = [
  'uniform vec4 uBend;',
  'vec3 bendP( vec3 p ) {',
  '  if ( uBend.w <= 0.0 ) return p;',
  '  vec2 d = p.xz - uBend.xz; float r = length( d ); if ( r < 1e-5 ) return p;',
  '  float th = r / uBend.w, rr = uBend.w + p.y; vec2 dir = d / r;',
  '  return vec3( uBend.x + dir.x * sin( th ) * rr, cos( th ) * rr - uBend.w, uBend.z + dir.y * sin( th ) * rr );',
  '}'].join('\n');
// aS.xyz = a line's direction, aS.w = half width: != 0 = the vertex is pushed sideways to face the camera (billboard line)
const VS = ['attribute vec4 aC; attribute vec4 aS; attribute float aK; varying vec4 vC; varying float vK;', BEND_GLSL,
  'void main() { vec3 p = ( modelMatrix * vec4( position, 1.0 ) ).xyz;',
  '  if ( aS.w != 0.0 ) { vec3 s = cross( aS.xyz, p - cameraPosition ); float l = length( s ); if ( l > 1e-6 ) p += s / l * aS.w; }',
  '  vC = aC; vK = aK; gl_Position = projectionMatrix * viewMatrix * vec4( bendP( p ), 1.0 ); }'].join('\n');
// uPM (anime styles, slashfx_anime.js): premultiplied output, so vK mixes solid colour (0) with added light (1) in one mesh
const FS = ['uniform float uPM; varying vec4 vC; varying float vK;', 'void main() { if ( vC.a <= 0.003 ) discard;',
  '  gl_FragColor = uPM > 0.5 ? vec4( vC.rgb * vC.a, vC.a * ( 1.0 - vK ) ) : vC; }'].join('\n');
const FLAT = new THREE.Vector4(0, 0, 0, 0);
const bendRef = () => (G.World3D && G.World3D.BEND) || FLAT;
const cl = (v, a, b) => v < a ? a : v > b ? b : v, sm = (a, b, x) => { const u = cl((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
const hash = (i, s) => { const x = Math.sin(i * 12.9898 + s * 78.233) * 43758.5453; return x - Math.floor(x); };
const easeOut = u => 1 - Math.pow(1 - cl(u, 0, 1), 3);

/* ---------------------------------------------------------------- the mesh + builder */
function SlashMesh(scene) {
  const g = new THREE.BufferGeometry();
  this.P = new Float32Array(MAXV * 3); this.C = new Float32Array(MAXV * 4); this.S = new Float32Array(MAXV * 4); this.X = new Uint32Array(MAXI);
  g.setAttribute('position', new THREE.BufferAttribute(this.P, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('aC', new THREE.BufferAttribute(this.C, 4).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('aS', new THREE.BufferAttribute(this.S, 4).setUsage(THREE.DynamicDrawUsage));
  this.K = new Float32Array(MAXV); g.setAttribute('aK', new THREE.BufferAttribute(this.K, 1).setUsage(THREE.DynamicDrawUsage));
  g.setIndex(new THREE.BufferAttribute(this.X, 1).setUsage(THREE.DynamicDrawUsage)); g.setDrawRange(0, 0); this.g = g;
  this.mat = new THREE.ShaderMaterial({vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: {uBend: {value: bendRef()}, uPM: {value: 0}}});
  this.m = new THREE.Mesh(g, this.mat); this.m.frustumCulled = false; this.m.renderOrder = 6; scene.add(this.m);
  this.nv = 0; this.ni = 0;
}
/* begin(glow, depth m, line weight x): depth > 0 = every strip is a slab that thick off its own plane (front + back +
   edge walls, Daniel 2026-12-05 "slash fx have thickness"); lw scales every thin part (lines, ink outlines, strands). */
SlashMesh.prototype.begin = function (glow, depth, lw) { this.nv = 0; this.ni = 0; this.depth = Math.max(0, +depth || 0); this.lw = Math.max(0, isFinite(+lw) ? +lw : 1); this.glow = !!glow; this.mat.uniforms.uPM.value = 0; this.mat.blending = glow ? THREE.AdditiveBlending : THREE.NormalBlending; this.mat.uniforms.uBend.value = bendRef(); };
// premultiplied blending for this frame (after begin, which resets it)
SlashMesh.prototype.premul = function () {
  const m = this.mat; m.uniforms.uPM.value = 1; m.blending = THREE.CustomBlending; m.blendEquation = THREE.AddEquation;
  m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor;
};
SlashMesh.prototype.v = function (P, c, a, S, w, k) {
  if (this.nv >= MAXV) return -1; const i = this.nv++; this.K[i] = this.glow ? 1 : cl(k || 0, 0, 1);
  this.P[i * 3] = P.x; this.P[i * 3 + 1] = P.y; this.P[i * 3 + 2] = P.z;
  this.C[i * 4] = c.r; this.C[i * 4 + 1] = c.g; this.C[i * 4 + 2] = c.b; this.C[i * 4 + 3] = cl(a, 0, 1);
  if (S) { this.S[i * 4] = S.x; this.S[i * 4 + 1] = S.y; this.S[i * 4 + 2] = S.z; this.S[i * 4 + 3] = w; } else { this.S[i * 4] = this.S[i * 4 + 1] = this.S[i * 4 + 2] = this.S[i * 4 + 3] = 0; }
  return i;
};
SlashMesh.prototype.tri = function (a, b, c) { if (a < 0 || b < 0 || c < 0 || this.ni + 3 > MAXI) return; this.X[this.ni++] = a; this.X[this.ni++] = b; this.X[this.ni++] = c; };
// a strip of pairs L = [[outer, inner, colour, alpha], ...] (flat colour per pair)
SlashMesh.prototype.strip = function (L) {
  if (this.depth > 0.0005 && L.length > 1) { this.slab(L); return; }
  let pa = -1, pb = -1;
  for (const p of L) {
    if (this.nv + 2 > MAXV) return;
    const a = this.v(p[0], p[2], p[3]), b = this.v(p[1], p[2], p[3]);
    if (pa >= 0) { this.tri(pa, pb, a); this.tri(pb, b, a); }
    pa = a; pb = b;
  }
};
// the strip as a slab depth m thick: front + back faces, outer + inner edge walls (walls a cel band darker), end caps
const _sn = new THREE.Vector3(), _st = new THREE.Vector3(), _sr = new THREE.Vector3();
SlashMesh.prototype.slab = function (L) {
  const h = this.depth / 2, n = L.length, F = [], Bk = [];
  for (let i = 0; i < n; i++) {
    const O = L[i][0], I = L[i][1];
    _st.copy(L[Math.min(n - 1, i + 1)][0]).add(L[Math.min(n - 1, i + 1)][1]).sub(L[Math.max(0, i - 1)][0]).sub(L[Math.max(0, i - 1)][1]);
    _sr.copy(O).sub(I);
    for (let k = 1; _sr.lengthSq() < 1e-12 && k < n; k++) { const j = i + k < n ? i + k : i - k; if (j >= 0 && j < n) _sr.copy(L[j][0]).sub(L[j][1]); }   // a pointed end: its neighbour's across
    if (_sr.lengthSq() < 1e-12) _sr.set(0, 1, 0);
    _sn.crossVectors(_sr, _st); if (_sn.lengthSq() < 1e-12) _sn.set(0, 0, 1); _sn.normalize();
    F.push([O.clone().addScaledVector(_sn, h), I.clone().addScaledVector(_sn, h), L[i][2], L[i][3]]);
    Bk.push([O.clone().addScaledVector(_sn, -h), I.clone().addScaledVector(_sn, -h), L[i][2], L[i][3]]);
  }
  const wall = (k, dk) => { let pa = -1, pb = -1;
    for (let i = 0; i < n; i++) { const c = L[i][2].clone().multiplyScalar(dk); const a = this.v(F[i][k], c, L[i][3]), b = this.v(Bk[i][k], c, L[i][3]);
      if (pa >= 0) { this.tri(pa, pb, a); this.tri(pb, b, a); } pa = a; pb = b; } };
  wall(1, 0.55); wall(0, 0.8);
  const cap = i => { const c = L[i][2].clone().multiplyScalar(0.65), a = this.v(F[i][0], c, L[i][3]), b = this.v(F[i][1], c, L[i][3]), d = this.v(Bk[i][0], c, L[i][3]), e = this.v(Bk[i][1], c, L[i][3]);
    this.tri(a, b, d); this.tri(b, e, d); };
  cap(0); cap(n - 1);
  const d0 = this.depth; this.depth = 0; this.strip(Bk); this.strip(F); this.depth = d0;
};
// the same strip grown by g m all round, in ink: the cel outline under a shape
SlashMesh.prototype.inkStrip = function (L, g, ink, alpha) {
  if (L.length < 2) return; g *= this.lw; if (g <= 0) return; const out = [], r = new THREE.Vector3(), t = new THREE.Vector3();
  for (let i = 0; i < L.length; i++) {
    const O = L[i][0], I = L[i][1]; r.copy(O).sub(I); const n = r.length(); if (n > 1e-6) r.divideScalar(n); else r.set(0, 0, 0);
    const Oo = O.clone().addScaledVector(r, g), Ii = I.clone().addScaledVector(r, -g);
    if (i === 0 || i === L.length - 1) {   // push the ends out along the strip too
      const j = i === 0 ? 1 : L.length - 2; t.copy(L[i][0]).add(L[i][1]).sub(L[j][0]).sub(L[j][1]); const tl = t.length(); if (tl > 1e-6) { t.divideScalar(tl); Oo.addScaledVector(t, g); Ii.addScaledVector(t, g); }
    }
    out.push([Oo, Ii, ink, alpha * L[i][3]]);
  }
  this.strip(out);
};
// a camera-facing line through pts (Vector3 list) with half widths W[i] and alphas A[i] (or numbers)
SlashMesh.prototype.line = function (pts, W, col, A) {
  const n = pts.length; if (n < 2) return; let pa = -1, pb = -1; const S = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    if (this.nv + 2 > MAXV) return;
    S.copy(pts[Math.min(n - 1, i + 1)]).sub(pts[Math.max(0, i - 1)]); if (S.lengthSq() < 1e-12) S.set(0, 1, 0); S.normalize();
    const w = (typeof W === 'number' ? W : W[i]) * this.lw, a = typeof A === 'number' ? A : A[i], c = Array.isArray(col) ? col[i] : col;
    const ia = this.v(pts[i], c, a, S, w), ib = this.v(pts[i], c, a, S, -w);
    if (pa >= 0) { this.tri(pa, pb, ia); this.tri(pb, ib, ia); }
    pa = ia; pb = ib;
  }
};
SlashMesh.prototype.end = function () {
  const g = this.g; g.attributes.position.needsUpdate = true; g.attributes.aC.needsUpdate = true; g.attributes.aS.needsUpdate = true; g.attributes.aK.needsUpdate = true; g.index.needsUpdate = true;
  g.setDrawRange(0, this.ni);
};
SlashMesh.prototype.clear = function () { this.nv = this.ni = 0; this.g.setDrawRange(0, 0); };
SlashMesh.prototype.setVisible = function (v) { this.m.visible = !!v; };
SlashMesh.prototype.dispose = function () { if (this.m.parent) this.m.parent.remove(this.m); this.mat.dispose(); this.g.dispose(); };

/* ---------------------------------------------------------------- helpers */
const V3 = () => new THREE.Vector3();
// u of entry e with its own lag / trail multipliers (age since it was cut, frozen at endT when frozen)
const uOf = (S, e, lagX, trailX, frozen) => {
  const age = frozen && S.endT >= 0 ? S.endT - e.t : e.age;
  return (age - S.lag - (lagX || 0)) / (S.trail * (trailX || 1));
};
// entries that are inside 0 <= u < 1, newest first, with u attached
function visible(S, lagX, trailX, frozen) {
  const out = [];
  for (let i = S.E.length - 1; i >= 0; i--) { const e = S.E[i], u = uOf(S, e, lagX, trailX, frozen); if (u < 0) continue; if (u >= 1) break; out.push({e, u, i}); }
  return out;
}
// a point at fraction f of grip -> outer edge
const along = (e, f, o) => (o || V3()).copy(e.G).lerp(e.O, f);
// the head taper (0 at the blade .. 1 a little way back), by u
const headT = (u, k) => cl(u / (k || 0.06), 0, 1);
// a colour mixed toward white
const mixW = (c, k) => c.clone().lerp(new THREE.Color(1, 1, 1), k);

/* ---------------------------------------------------------------- the ten styles */
const B = {};

// the plain crescent band (eblade3d.js SwingStroke's look) through the builder, so it can have depth / line weight
B.band = function (M, S) {
  const L = S.look, T = S.T, vis = visible(S, 0, 1); if (vis.length < 2) return;
  const col = [], core = [], shade = [], sa = T.shade_at_pct / 100;
  for (const {e, u} of vis) {
    const W = e.w * Math.pow(1 - u, T.taper), a = L.alpha * (T.fade === 'smooth' ? 1 - 0.58 * u : u < 0.35 ? 1 : u < 0.7 ? 0.72 : 0.42), I = e.O.clone().addScaledVector(e.R, -W);
    col.push([e.O, I, L.col, a]); shade.push([e.O.clone().lerp(I, sa), I, L.shade, a]); core.push([e.O, e.O.clone().lerp(I, L.coreW * (1 - 0.5 * u)), L.core, a]);
  }
  if (T.ink_m > 0) M.inkStrip(col, T.ink_m, L.ink, 0.85);
  M.strip(col); if (sa < 1) M.strip(shade); if (L.coreW > 0) M.strip(core);
};
// three sheets that peel apart + frayed tail + tip sparks
B.layered = function (M, S) {
  const L = S.look, TR = S.T, ff = TR.fray_from_pct / 100, layers = [
    {tm: TR.under_len_pct / 100, lag: 0, wm: 1.6 * TR.under_w_pct / 160, c: L.shade, a: TR.under_alpha_pct / 100, fray: TR.fray, under: true},
    {tm: 1.0, lag: 0, wm: 1.0, c: L.col, a: 1},
    {tm: TR.core_len_pct / 100, lag: 0, wm: Math.max(0.12, L.coreW * 0.7), c: L.core, a: 1}];
  layers.forEach(ly => {
    if (ly.tm <= 0 || ly.wm <= 0 || ly.a <= 0) return;
    const vis = visible(S, ly.lag, ly.tm), st = [];
    for (const {e, u, i} of vis) {
      let w = e.w * ly.wm * Math.pow(1 - u, 0.75) * headT(u, 0.05);
      if (ly.fray && u > ff) w *= 0.45 + 0.55 * hash(i, S.seed + 3) * (1 - sm(ff, 1, u) * 0.5);
      st.push([e.O, e.O.clone().addScaledVector(e.R, -w), ly.c, L.alpha * ly.a * (ly.under ? 1 - u * 0.6 : 1)]);
    }
    if (ly.under) M.inkStrip(st, 0.022, L.ink, 0.85);
    M.strip(st);
  });
  // sparks: a few samples throw a streak off the edge along the swing, shrinking to a dot
  const P = V3(), Q = V3(), T = V3(), life = TR.spark_life_ms, ch = TR.sparks_pct / 100;
  if (ch > 0) for (let i = 1; i < S.E.length; i++) {
    const e = S.E[i]; if (hash(i, S.seed + 11) >= ch || e.age > life || e.age < 0) continue;
    T.copy(e.O).sub(S.E[i - 1].O); if (T.lengthSq() < 1e-10) continue; T.normalize().addScaledVector(e.R, 0.25 + 0.6 * hash(i, S.seed + 13)).normalize();
    const tt = e.age / 1000, v = TR.spark_speed * (6 + 7 * hash(i, S.seed + 17)) / 9.5, d = v * tt - 0.5 * v * tt * tt / Math.max(0.03, life / 1000), k = 1 - e.age / life;
    P.copy(e.O).addScaledVector(T, d); P.y -= TR.spark_gravity * tt * tt;
    Q.copy(P).addScaledVector(T, -(TR.spark_len_m * (0.04 + 0.42 * k * k) / 0.46));
    M.line([Q.clone(), P.clone()], [0.012 + 0.012 * k, 0.006], [L.col, L.core], L.alpha * (0.4 + 0.6 * k));
  }
};

// five thin lines across the blade, staggered
B.strands = function (M, S) {
  const L = S.look, T = S.T, n = Math.round(T.count), C = [L.core, L.col, L.pale, L.col, L.shade];
  // the designed 5-strand shape (radius, length, lag, width), resampled for any count and scaled to the traits
  const RR = [0, 0.1, 0.2, 0.32, 0.44], TT = [0, 0.2 / 0.73, 0.4 / 0.73, 0.55 / 0.73, 1], LL = [0, 14, 28, 40, 54], WW = [1.35, 1, 0.9, 0.75, 0.6];
  const rs = (A, f) => { const x = f * 4, i = Math.min(3, Math.floor(x)); return A[i] + (A[i + 1] - A[i]) * (x - i); };
  const P = V3();
  for (let j = 0; j < n; j++) {
    const f = n > 1 ? j / (n - 1) : 0, Rj = 1 - (1 - T.inner_pct / 100) * rs(RR, f) / 0.44, TMj = (T.len_outer_pct + (T.len_inner_pct - T.len_outer_pct) * rs(TT, f)) / 100;
    const WMj = rs(WW, f) * T.width_pct / 100, Cj = C[j % C.length];
    const vis = visible(S, T.stagger_ms * rs(LL, f) / 54, TMj), st = [];
    for (const {e, u} of vis) {
      const hw = M.lw * (0.012 + e.w * 0.045) * WMj * Math.pow(1 - u, 0.8) * headT(u, 0.1);
      // radius from the grip along this blade: the outer strand sits ON the edge, the inner ones down the blade
      along(e, Rj, P);
      const Pn = P.clone().addScaledVector(e.R, (1 - Rj) * e.w * T.bunch_pct / 100);   // pulled a little toward the band so they bunch
      st.push([Pn.clone().addScaledVector(e.R, hw), Pn.clone().addScaledVector(e.R, -hw), Cj, L.alpha * (1 - 0.35 * u)]);
    }
    M.inkStrip(st, 0.012, L.ink, 0.8); M.strip(st);
  }
};

// needle-ended fat smear with cel bands + ink speed slits
B.smear = function (M, S) {
  const L = S.look, T = S.T, vis = visible(S, 0, 1), fat = T.fat_pct / 100;
  if (vis.length < 2) return;
  const bands = [[0, Math.max(0.06, L.coreW * 0.4), L.core], [Math.max(0.06, L.coreW * 0.4), 0.55, L.col], [0.55, 0.84, L.shade], [0.84, 1, L.shade.clone().multiplyScalar(0.6)]];
  const prof = u => Math.pow(Math.sin(Math.PI * cl(u, 0, 1)), T.needle);
  const outline = [];
  for (const {e, u} of vis) outline.push([e.O, e.O.clone().addScaledVector(e.R, -e.w * fat * prof(u)), L.ink, L.alpha]);
  if (T.ink_m > 0) M.inkStrip(outline, T.ink_m, L.ink, 0.9);
  for (const b of bands) {
    const st = [];
    for (const {e, u} of vis) { const W = e.w * fat * prof(u); st.push([e.O.clone().addScaledVector(e.R, -W * b[0]), e.O.clone().addScaledVector(e.R, -W * b[1]), b[2], L.alpha * (b[0] > 0.8 ? 0.7 : 1)]); }
    M.strip(st);
  }
  // ink slits along the body (shorter than the smear, staggered): 2 = [0.62, 0.12, 0.62], [0.76, 0.28, 0.82] as designed
  const ns = Math.round(T.slits);
  for (let j = 0; j < ns; j++) {
    const f = ns > 1 ? j / (ns - 1) : 0.5, s = [0.62 + 0.14 * f, 0.12 + 0.16 * f, 0.62 + 0.2 * f], pts = [], W = [];
    for (const {e, u} of vis) { if (u < s[1] || u > s[2]) continue; const k = Math.sin(Math.PI * (u - s[1]) / (s[2] - s[1]));
      pts.push(e.O.clone().addScaledVector(e.R, -e.w * fat * prof(u) * s[0])); W.push((0.004 + e.w * 0.035 * k) * T.slit_w_pct / 100); }
    if (pts.length > 1 && T.slit_w_pct > 0) M.line(pts, W, L.ink, L.alpha * 0.9);
  }
};

// spin ring: >= 240 deg closes into a spinning ring flying outward; else the arc is thrown outward from the pivot
B.ring = function (M, S) {
  const L = S.look, T = S.T, E = S.E; if (E.length < 2) return;
  const ended = S.endT >= 0, ea = ended ? S.now - S.endT : 0, ex = easeOut(ea / T.fly_ms), fade = T.fly_ms + 20, lm = T.len_pct / 100, th = T.thin_pct / 100;
  // the swing's own pivot (mean grip) and sweep
  const C = V3(), Nm = V3(); let sweep = 0, rad = 0, wm = 0, n = 0; const a = V3(), b = V3();
  const vis0 = visible(S, 0, lm, true); if (vis0.length < 2) return;
  for (const {e} of vis0) { C.add(e.G); Nm.add(e.N); n++; }
  C.divideScalar(n); Nm.normalize(); if (Nm.lengthSq() < 0.5) Nm.set(0, 1, 0);
  for (let k = 1; k < vis0.length; k++) { a.copy(vis0[k - 1].e.O).sub(C); b.copy(vis0[k].e.O).sub(C); sweep += a.angleTo(b); }
  for (const {e} of vis0) { rad += e.O.distanceTo(C); wm += e.w; } rad /= n; wm /= n;
  const closed = T.mode === 'always' || (T.mode === 'auto' && sweep >= T.close_deg * Math.PI / 180);
  if (closed && ended) {
    // full ring in the swing plane, spinning on in the swing's direction while it flies out and thins
    const e1 = a.copy(vis0[0].e.O).sub(C); e1.addScaledVector(Nm, -e1.dot(Nm)).normalize(); const e2 = V3().crossVectors(Nm, e1);
    const spin = (vis0.length > 1 ? Math.sign(V3().subVectors(vis0[0].e.O, vis0[1].e.O).dot(e2)) || 1 : 1) * ex * T.spin_deg * Math.PI / 180;
    const R0 = rad * (1 + T.grow_pct / 100 * ex), W = Math.max(0.03, wm * 0.9 * (1 - th * ex)), al = L.alpha * (1 - sm(0.45, 1, ea / fade)), seg = 72;
    const ring = (r0, r1, col, alp, lead) => { const st = [];
      for (let i = 0; i <= seg; i++) { const t = i / seg, ang = spin + t * Math.PI * 2, d = e1.clone().multiplyScalar(Math.cos(ang)).addScaledVector(e2, Math.sin(ang));
        const k = lead ? Math.pow(1 - t, 1.5) : 1; st.push([C.clone().addScaledVector(d, r0), C.clone().addScaledVector(d, r0 - (r0 - r1) * k), col, alp * (lead ? 1 - t : 1)]); }
      return st; };
    const base = ring(R0, R0 - W, L.col, al * 0.9, false); M.inkStrip(base, 0.02, L.ink, 0.8); M.strip(base);
    M.strip(ring(R0 - W * 0.55, R0 - W, L.shade, al, false));
    M.strip(ring(R0, R0 - W * Math.max(0.15, L.coreW * 0.5), L.core, al, true));   // the bright leading part of the spin
    return;
  }
  // open, or a short swing that ended: the crescent, thrown outward from the pivot after the end
  const vis = ended ? vis0 : visible(S, 0, lm), st = [], core = [];
  for (const {e, u} of vis) {
    const k = 1 + T.throw_pct / 100 * ex, O = C.clone().addScaledVector(V3().subVectors(e.O, C), k);
    const W = e.w * Math.pow(1 - u, 0.6) * headT(u, 0.05) * (1 - th * 0.65 / 0.75 * ex), al = L.alpha * (1 - sm(0.3, 1, ea / fade));
    st.push([O, O.clone().addScaledVector(e.R, -W), L.col, al]); core.push([O, O.clone().addScaledVector(e.R, -W * Math.max(0.12, L.coreW)), L.core, al]);
  }
  M.inkStrip(st, 0.02, L.ink, 0.8); M.strip(st); M.strip(core);
};

// whole swept area flashes as a sheet with radial streaks + a rim
B.fan = function (M, S) {
  const L = S.look, T = S.T, vis = visible(S, 0, 1); if (vis.length < 2) return;
  const sheet = [], rim = [], P = V3(), inr = T.inner_pct / 100, sa = T.sheet_alpha_pct / 100, ch = T.streaks_pct / 100;
  for (const {e, u} of vis) {
    along(e, inr, P); const fl = T.flash_ms > 0 ? cl(1 - e.age / T.flash_ms, 0, 1) : 0;
    sheet.push([e.O, P.clone(), fl > 0 ? mixW(L.col, 0.6 * fl) : L.col, L.alpha * sa * (0.42 + 0.4 * fl) * Math.pow(1 - u, 1.3) * headT(u, 0.03)]);
    const rw = M.lw * (0.025 + e.w * 0.22) * T.rim_w_pct / 100 * Math.pow(1 - u, 0.7) * headT(u, 0.05);
    rim.push([e.O, e.O.clone().addScaledVector(e.R, -rw), u < 0.4 ? L.core : L.pale, L.alpha]);
  }
  if (sa > 0) M.strip(sheet);
  if (T.rim_w_pct > 0) { M.inkStrip(rim, 0.016, L.ink, 0.85); M.strip(rim); }
  // radial streaks, hilt-side to the edge, on a seeded share of the samples
  if (ch > 0) for (const {e, u, i} of vis) {
    if (u > 0.7 || hash(i, S.seed + 5) >= ch) continue;
    const s0 = 0.3 + 0.35 * hash(i, S.seed + 7);
    M.line([along(e, s0), e.O.clone().addScaledVector(e.R, T.streak_len_m * (0.05 + 0.25 * hash(i, S.seed + 9)) / 0.3)], [0.004, 0.012 * (1 - u)], i % 2 ? L.core : L.col, L.alpha * (1 - u / 0.7));
  }
};

// straight sharp chords with gaps, re-cut every 2 frames while live
B.angular = function (M, S) {
  const L = S.look, T = S.T, vis = visible(S, 0, 1); if (vis.length < 3) return;
  const cum = [0]; for (let k = 1; k < vis.length; k++) cum.push(cum[k - 1] + vis[k].e.O.distanceTo(vis[k - 1].e.O));
  const tot = cum[cum.length - 1]; if (tot < 0.05) return;
  const frame = Math.floor((S.endT >= 0 ? S.endT : S.now) / T.recut_ms), sd = S.seed * 31 + frame, jt = T.jitter_pct / 100;
  const nseg = Math.max(Math.min(2, T.max_shards), Math.min(T.max_shards, Math.round(tot / T.chord_m)));
  // key points along the arc (equal length, jittered), each with its width + inward dir
  const at = s => { let k = 1; while (k < cum.length - 1 && cum[k] < s) k++; const f = cl((s - cum[k - 1]) / Math.max(1e-6, cum[k] - cum[k - 1]), 0, 1);
    const A = vis[k - 1], Bv = vis[k]; return {P: A.e.O.clone().lerp(Bv.e.O, f), R: A.e.R.clone().lerp(Bv.e.R, f).normalize(), w: A.e.w + (Bv.e.w - A.e.w) * f, u: A.u + (Bv.u - A.u) * f}; };
  const keys = [];
  for (let j = 0; j <= nseg; j++) { const s = tot * Math.min(1, (j + (j > 0 && j < nseg ? (hash(j, sd) - 0.5) * 0.4 * jt : 0)) / nseg), K = at(s);
    K.P.addScaledVector(K.R, (hash(j, sd + 1) - 0.5) * K.w * 0.35 * jt); keys.push(K); }
  for (let j = 0; j < nseg; j++) {
    const A = keys[j], Bk = keys[j + 1], g = T.gap_pct / 100, a = A.P.clone().lerp(Bk.P, g), b = A.P.clone().lerp(Bk.P, 1 - g);
    const um = (A.u + Bk.u) / 2, R = A.R.clone().add(Bk.R).normalize(), w = (A.w + Bk.w) / 2 * T.width_pct / 100 * Math.pow(1 - um, 0.7) * (0.95 + T.width_var_pct / 100 * (hash(j, sd + 2) - 0.5)) * headT(um, 0.04);
    if (w < 0.004) continue;
    const mid = a.clone().lerp(b, 0.5 + 0.15 * jt * (2 * hash(j, sd + 3) - 1)), inn = mid.clone().addScaledVector(R, -w), out = mid.clone().addScaledVector(R, w * 0.18);
    const al = L.alpha * (1 - 0.4 * um), gr = 0.022 * M.lw, ab = b.clone().sub(a).normalize();
    // each shard = a diamond strip (a -> [out, inn] -> b), so it takes the slab depth too: ink, colour, shade, white edge
    const dia = (A0, O1, I1, B0, c) => M.strip([[A0, A0, c, al], [O1, I1, c, al], [B0, B0, c, al]]);
    if (gr > 0) dia(a.clone().addScaledVector(ab, -gr * 2), out.clone().addScaledVector(R, gr), inn.clone().addScaledVector(R, -gr), b.clone().addScaledVector(ab, gr * 2), L.ink);
    dia(a, out, inn, b, L.col);
    dia(a.clone().lerp(inn, 0.45), a.clone().lerp(inn, 0.45).lerp(b.clone().lerp(inn, 0.45), 0.5), inn, b.clone().lerp(inn, 0.45), L.shade);
    const sh = mid.clone().addScaledVector(R, -w * 0.55), cw = Math.max(0.15, L.coreW) * 0.5;
    dia(a, out, mid.clone().lerp(sh, cw), b, L.core);
  }
};

/* thin arc, then the overshoot: when the swing stops needle streaks shoot on past its end (forward) and / or back past
   where it began, hang, then collapse. Traits (S.T): dir both / forward / back, len_m (0 = auto 1.2 x arc, 1.8-5 m),
   back_pct, back_delay_ms, lines + spread_deg + fan_in (a fan of lines in / across the swing plane, side lines seeded
   up to len_jit_pct shorter), bend_pct (0 = straight on, 100 = keeps the arc's curve), shoot_ms, hold_ms, collapse_ms,
   collapse forward (toward its far tip) / back (into the swing) / fade, width_pct, arc_w_pct. */
const _sq = new THREE.Quaternion();
// where the swing leaves one end: the tip O, its heading T, the turning axis + rate (rad / m) of the last stretch
function streakEnd(c, b, a) {
  const T = c.O.clone().sub(b.O); if (T.lengthSq() < 1e-10) return null; T.normalize();
  const t1 = b.O.clone().sub(a.O), t2 = c.O.clone().sub(b.O), ds = (t1.length() + t2.length()) / 2, ax = V3().crossVectors(t1, t2);
  const k = ds > 1e-5 && ax.lengthSq() > 1e-12 ? t1.angleTo(t2) / ds : 0; if (ax.lengthSq() > 1e-12) ax.normalize(); else ax.copy(c.N);
  return {O: c.O, T, ax, k, N: c.N, R: c.R};
}
B.streak = function (M, S) {
  const L = S.look, TR = S.T, vis = visible(S, 0, 1), aw = TR.arc_w_pct / 100;
  if (vis.length > 1 && aw > 0) {
    const st = [], core = [];
    for (const {e, u} of vis) { const W = e.w * aw * M.lw * Math.pow(1 - u, 0.6) * headT(u, 0.05);
      st.push([e.O, e.O.clone().addScaledVector(e.R, -W), L.col, L.alpha]); core.push([e.O, e.O.clone().addScaledVector(e.R, -W * Math.max(0.3, L.coreW)), L.core, L.alpha]); }
    M.inkStrip(st, 0.014, L.ink, 0.85); M.strip(st); M.strip(core);
  }
  if (S.endT < 0 || S.E.length < 3) return;
  const ea = S.now - S.endT, E = S.E, n = E.length;
  let len = 0, wm = 0; for (let k = 1; k < n; k++) len += E[k].O.distanceTo(E[k - 1].O); for (const e of E) wm += e.w; wm /= n;
  const Ls = TR.len_m > 0 ? TR.len_m : cl(len * 1.2, 1.8, 5), bend = TR.bend_pct / 100, nl = Math.max(1, Math.round(TR.lines)), sp = TR.spread_deg * Math.PI / 180;
  // a path from O along heading H, turning about ax by k rad / m: 24 steps over Lk, read at any s by lerp
  const path = (O, H, ax, k, Lk) => { const P = [O.clone()], h = H.clone(), ds = Lk / 24; if (k) _sq.setFromAxisAngle(ax, k * ds);
    for (let i = 1; i <= 24; i++) { P.push(P[i - 1].clone().addScaledVector(h, ds)); if (k) h.applyQuaternion(_sq).normalize(); } return P; };
  const at = (P, f) => { const x = cl(f, 0, 1) * 24, i = Math.min(23, Math.floor(x)); return P[i].clone().lerp(P[i + 1], x - i); };
  const shoot = (D, Lk, dl, wk) => {
    const g2 = TR.shoot_ms > 0 ? easeOut((ea - dl) / TR.shoot_ms) : ea >= dl ? 1 : 0, c2 = sm(TR.hold_ms + dl, TR.hold_ms + TR.collapse_ms + dl, ea);
    if (g2 <= 0 || c2 >= 1 || Lk <= 0.01) return;
    let f0, f1, al = L.alpha * (1 - c2 * 0.5);
    if (TR.collapse === 'back') { f0 = 0; f1 = g2 * (1 - c2); } else if (TR.collapse === 'fade') { f0 = 0; f1 = g2; al = L.alpha * (1 - c2); } else { f0 = c2; f1 = g2; }
    if (f1 - f0 < 1e-3) return;
    const w0 = Math.max(0.012, wm * 0.075) * TR.width_pct / 100 * wk * (1 - 0.5 * c2);
    for (let j = 0; j < nl; j++) {
      const off = nl > 1 ? (j / (nl - 1) - 0.5) * sp : 0, H = D.T.clone();
      if (off) H.applyAxisAngle(TR.fan_in === 'across' ? D.R : D.N, off);
      const Lj = Lk * (nl > 1 && Math.abs(off) > 1e-6 ? 1 - TR.len_jit_pct / 100 * hash(j, S.seed + 61) : 1), P = path(D.O, H, D.ax, D.k * bend, Lj);
      const wj = w0 * (nl > 1 && Math.abs(off) > 1e-6 ? 0.7 : 1);
      const pts = [], W = [], Wc = []; for (let k = 0; k <= 12; k++) { const f = k / 12; pts.push(at(P, f0 + (f1 - f0) * f)); W.push(wj * Math.pow(1 - f, 0.8) + 0.003); Wc.push((wj * Math.pow(1 - f, 0.8)) * 0.4 + 0.002); }
      M.line(pts, W.map(w => w + 0.01), L.ink, al * 0.85); M.line(pts, W, L.col, al); M.line(pts, Wc, L.core, al);
    }
  };
  if (TR.dir !== 'back') { const D = streakEnd(E[n - 1], E[n - 3], E[Math.max(0, n - 5)]); if (D) shoot(D, Ls, 0, 1); }
  if (TR.dir !== 'forward') { const D = streakEnd(E[0], E[2], E[Math.min(n - 1, 4)]); if (D) shoot(D, Ls * TR.back_pct / 100, TR.back_delay_ms, 1); }
};

// manga motion lines spreading apart
B.wake = function (M, S) {
  const L = S.look, T = S.T, cols = [L.ink, L.col, L.core, L.col, L.pale, L.ink, L.col, L.core, L.shade, L.col, L.pale];
  const r0 = T.reach_min_pct / 100, r1 = Math.max(r0, T.reach_max_pct / 100), rm = r0 + (r1 - r0) * 0.35 / 0.78, l0 = T.len_min_pct / 100, l1 = Math.max(l0, T.len_max_pct / 100);
  for (let j = 0; j < Math.round(T.count); j++) {
    const rf = r0 + (r1 - r0) * hash(j, S.seed + 21), tm = l0 + (l1 - l0) * hash(j, S.seed + 23), lg = T.lag_ms * hash(j, S.seed + 25), wd = (0.006 + 0.014 * hash(j, S.seed + 27)) * T.width_pct / 100;
    if (wd <= 0) continue;
    const vis = visible(S, lg, tm); if (vis.length < 2) continue;
    const pts = [], W = [], A = [], P = V3();
    for (const {e, u} of vis) {
      along(e, 1, P).addScaledVector(e.R, -(1 - rf) * e.O.distanceTo(e.G));   // radius rf of grip -> edge (past the edge for rf > 1)
      P.addScaledVector(e.R, 0.55 * T.spread_pct / 100 * u * (rf - rm)).addScaledVector(e.N, 0.2 * T.drift_pct / 100 * u * (hash(j, S.seed + 29) - 0.5));
      pts.push(P.clone()); W.push(wd * Math.sin(Math.PI * cl(u, 0, 1) * 0.85 + 0.15)); A.push(L.alpha * (1 - u * 0.5));
    }
    M.line(pts, W, cols[j % cols.length], A);
  }
};

// whip crescent whose tail rolls into a tightening spiral
B.curl = function (M, S) {
  const L = S.look, T = S.T, vis = visible(S, 0, T.len_pct / 100); if (vis.length < 3) return;
  const ended = S.endT >= 0, ea = ended ? S.now - S.endT : 0;
  const N = vis[0].e.N.clone(); const e1 = vis[0].e.O.clone().sub(vis[1].e.O); e1.addScaledVector(N, -e1.dot(N)); if (e1.lengthSq() < 1e-10) return; e1.normalize();
  const e2 = V3().crossVectors(N, e1);
  // 2D path (newest first) and its own turning
  const xy = vis.map(v => { const d = v.e.O.clone().sub(vis[0].e.O); return [d.dot(e1), d.dot(e2)]; });
  let turn = 0; const hd = [];
  for (let k = 1; k < xy.length; k++) hd.push(Math.atan2(xy[k][1] - xy[k - 1][1], xy[k][0] - xy[k - 1][0]));
  for (let k = 1; k < hd.length; k++) { let d = hd[k] - hd[k - 1]; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; turn += d; }
  const sg = (turn >= 0 ? 1 : -1) * (T.spin === 'flip' ? -1 : 1), K = Math.PI * 2 * T.turns * (1 + T.tighten_pct / 100 * sm(0, T.fade_ms, ea)), cf = T.from_pct / 100;
  const Q = [[0, 0]]; let acc = 0;
  for (let k = 1; k < xy.length; k++) {
    const u = vis[k].u, c = sm(cf, 1, u), l = Math.hypot(xy[k][0] - xy[k - 1][0], xy[k][1] - xy[k - 1][1]) * (1 - T.shrink_pct / 100 * c);
    acc = sg * K * c * c; const h = hd[k - 1] + acc;
    Q.push([Q[k - 1][0] + Math.cos(h) * l, Q[k - 1][1] + Math.sin(h) * l]);
  }
  const to3 = p => vis[0].e.O.clone().addScaledVector(e1, p[0]).addScaledVector(e2, p[1]);
  const st = [], core = [], shade = [], al = L.alpha * (1 - sm(0, T.fade_ms, ea));
  for (let k = 0; k < Q.length; k++) {
    const a = Q[Math.max(0, k - 1)], b = Q[Math.min(Q.length - 1, k + 1)], tx = b[0] - a[0], ty = b[1] - a[1], tl = Math.hypot(tx, ty) || 1;
    const nx = -ty / tl * sg, ny = tx / tl * sg;   // toward the inside of the curl
    const u = vis[k].u, W = vis[k].e.w * T.width_pct / 100 * Math.pow(1 - u, 0.55) * headT(u, 0.05);
    const O = to3(Q[k]), I = to3([Q[k][0] + nx * W, Q[k][1] + ny * W]);
    st.push([O, I, L.col, al]); core.push([O, O.clone().lerp(I, Math.max(0.12, L.coreW * 0.6)), L.core, al]); shade.push([O.clone().lerp(I, 0.6), I, L.shade, al]);
  }
  M.inkStrip(st, 0.02, L.ink, 0.85); M.strip(st); M.strip(shade); M.strip(core);
};

// redrawn on threes: a fresh held drawing every 50 ms, the previous one left as a ghost
B.stepped = function (M, S) {
  const L = S.look, T = S.T, HOLD = T.hold_ms, now = S.now, K = Math.floor(now / HOLD);
  const draw = (k, ghost) => {
    const Tk = k * HOLD, sd = S.seed * 13 + k, wk = 1.05 + T.width_var_pct / 100 * (hash(k, S.seed + 41) - 0.5), push = (hash(k, S.seed + 43) - 0.5) * T.push_m;
    const st = [], core = [], shade = [];
    for (let i = S.E.length - 1; i >= 0; i--) {
      const e = S.E[i]; if (e.t > Tk) continue; const u = (Tk - e.t - S.lag) / S.trail; if (u < 0) continue; if (u >= 1) break;
      const O = e.O.clone().addScaledVector(e.R, push), W = e.w * wk * (u < 0.82 ? 1 - u * 0.35 : (1 - u) / 0.18 * 0.71) * headT(u, 0.04);
      const I = O.clone().addScaledVector(e.R, -W);
      st.push([O, I, ghost ? L.col : L.col, ghost ? L.alpha * T.ghost_alpha_pct / 100 : L.alpha]);
      if (!ghost) { core.push([O, O.clone().lerp(I, Math.max(0.12, L.coreW)), L.core, L.alpha]); shade.push([O.clone().lerp(I, 0.62), I, L.shade, L.alpha]); }
    }
    void sd;
    if (!ghost && T.ink_m > 0) M.inkStrip(st, T.ink_m, L.ink, 0.95);
    M.strip(st); if (!ghost) { M.strip(shade); M.strip(core); }
  };
  if (T.ghost && T.ghost_alpha_pct > 0) draw(K - 1, true); draw(K, false);
};

// the band width only changes once per game tick (sub-steps share it): smooth it along the stroke so inner edges never stair-step
function smoothW(E) {
  if (E.length < 3) return; const w = E.map(e => e.w);
  for (let p = 0; p < 3; p++) for (let i = 1; i < w.length - 1; i++) w[i] = (w[i - 1] + 2 * w[i] + w[i + 1]) / 4;
  E.forEach((e, i) => { if (e.w > 1e-6) { e.I = e.O.clone().addScaledVector(e.R, -w[i]); e.w = w[i]; } });
}
function build(style, M, S) { const f = B[style]; if (!f) return; if (!S.T) S.T = traits(style); smoothW(S.E); f(M, S); }
// another file's style (slashfx_anime.js): its rows, how long it hangs on past Lasts (ms) and its builder
function add(key, name, rows, extra, builder) {
  STYLES.push(key); NAMES[key] = name; TRAITS[key] = rows.map(r => Object.assign({}, r)); EXTRA[key] = 0; EXTRA_FN[key] = extra; B[key] = builder;
}
G.SLASHFX3D = {STYLES, NAMES, EXTRA, TRAITS, traits, extraMs, hitInner, SlashMesh, build, add};
})(window);

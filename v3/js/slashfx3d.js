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
   lag, trail (ms), look {col, core, shade, ink, pale (THREE.Color), coreW, alpha}, seed}. */
(function (G) {
const THREE = G.THREE;
const STYLES = ['band', 'layered', 'strands', 'smear', 'ring', 'fan', 'angular', 'streak', 'wake', 'curl', 'stepped'];
const NAMES = {band: 'Band (plain crescent)', layered: 'Layered sweep (three sheets peel apart, tip sparks)', strands: 'Strand fan (bundle of thin cuts)',
  smear: 'Smear frame (needle ends, fat middle)', ring: 'Spin ring (closes and flies outward)', fan: 'Swept sheet (whole arc flashes, radial streaks)',
  angular: 'Angular cut (sharp chords, re-cut every frame)', streak: 'Overshoot streak (the cut shoots on past the swing)',
  wake: 'Motion lines (manga speed lines spreading)', curl: 'Whip curl (tail rolls into a spiral)', stepped: 'Held frames (redrawn on threes)'};
// how long after a stroke's last sample its style keeps drawing (ms, on top of lag + trail)
const EXTRA = {band: 0, layered: 220, strands: 120, smear: 0, ring: 380, fan: 0, angular: 0, streak: 480, wake: 160, curl: 260, stepped: 60};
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
const VS = ['attribute vec4 aC; attribute vec4 aS; varying vec4 vC;', BEND_GLSL,
  'void main() { vec3 p = ( modelMatrix * vec4( position, 1.0 ) ).xyz;',
  '  if ( aS.w != 0.0 ) { vec3 s = cross( aS.xyz, p - cameraPosition ); float l = length( s ); if ( l > 1e-6 ) p += s / l * aS.w; }',
  '  vC = aC; gl_Position = projectionMatrix * viewMatrix * vec4( bendP( p ), 1.0 ); }'].join('\n');
const FS = ['varying vec4 vC;', 'void main() { if ( vC.a <= 0.003 ) discard; gl_FragColor = vC; }'].join('\n');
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
  g.setIndex(new THREE.BufferAttribute(this.X, 1).setUsage(THREE.DynamicDrawUsage)); g.setDrawRange(0, 0); this.g = g;
  this.mat = new THREE.ShaderMaterial({vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: {uBend: {value: bendRef()}}});
  this.m = new THREE.Mesh(g, this.mat); this.m.frustumCulled = false; this.m.renderOrder = 6; scene.add(this.m);
  this.nv = 0; this.ni = 0;
}
/* begin(glow, depth m, line weight x): depth > 0 = every strip is a slab that thick off its own plane (front + back +
   edge walls, Daniel 2026-12-05 "slash fx have thickness"); lw scales every thin part (lines, ink outlines, strands). */
SlashMesh.prototype.begin = function (glow, depth, lw) { this.nv = 0; this.ni = 0; this.depth = Math.max(0, +depth || 0); this.lw = Math.max(0, isFinite(+lw) ? +lw : 1); this.mat.blending = glow ? THREE.AdditiveBlending : THREE.NormalBlending; this.mat.uniforms.uBend.value = bendRef(); };
SlashMesh.prototype.v = function (P, c, a, S, w) {
  if (this.nv >= MAXV) return -1; const i = this.nv++;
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
  const g = this.g; g.attributes.position.needsUpdate = true; g.attributes.aC.needsUpdate = true; g.attributes.aS.needsUpdate = true; g.index.needsUpdate = true;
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
  const L = S.look, vis = visible(S, 0, 1); if (vis.length < 2) return;
  const col = [], core = [], shade = [];
  for (const {e, u} of vis) {
    const W = e.w * Math.pow(1 - u, 0.6), a = L.alpha * (u < 0.35 ? 1 : u < 0.7 ? 0.72 : 0.42), I = e.O.clone().addScaledVector(e.R, -W);
    col.push([e.O, I, L.col, a]); shade.push([e.O.clone().lerp(I, 0.72), I, L.shade, a]); core.push([e.O, e.O.clone().lerp(I, L.coreW * (1 - 0.5 * u)), L.core, a]);
  }
  M.strip(col); M.strip(shade); if (L.coreW > 0) M.strip(core);
};
// three sheets that peel apart + frayed tail + tip sparks
B.layered = function (M, S) {
  const L = S.look, layers = [
    {tm: 1.45, lag: 0, wm: 1.6, c: L.shade, a: 0.55, fray: true},
    {tm: 1.0, lag: 0, wm: 1.0, c: L.col, a: 1},
    {tm: 0.55, lag: 0, wm: Math.max(0.12, L.coreW * 0.7), c: L.core, a: 1}];
  layers.forEach((ly, k) => {
    const vis = visible(S, ly.lag, ly.tm), st = [];
    for (const {e, u, i} of vis) {
      let w = e.w * ly.wm * Math.pow(1 - u, 0.75) * headT(u, 0.05);
      if (ly.fray && u > 0.45) w *= 0.45 + 0.55 * hash(i, S.seed + 3) * (1 - sm(0.45, 1, u) * 0.5);
      st.push([e.O, e.O.clone().addScaledVector(e.R, -w), ly.c, L.alpha * ly.a * (k === 0 ? 1 - u * 0.6 : 1)]);
    }
    if (k === 0) M.inkStrip(st, 0.022, L.ink, 0.85);
    M.strip(st);
  });
  // sparks: a few samples throw a streak off the edge along the swing, shrinking to a dot
  const P = V3(), Q = V3(), T = V3();
  for (let i = 1; i < S.E.length; i++) {
    const e = S.E[i]; if (hash(i, S.seed + 11) > 0.2 || e.age > 300 || e.age < 0) continue;
    T.copy(e.O).sub(S.E[i - 1].O); if (T.lengthSq() < 1e-10) continue; T.normalize().addScaledVector(e.R, 0.25 + 0.6 * hash(i, S.seed + 13)).normalize();
    const tt = e.age / 1000, v = 6 + 7 * hash(i, S.seed + 17), d = v * tt - 0.5 * v * tt * tt / 0.3, k = 1 - e.age / 300;
    P.copy(e.O).addScaledVector(T, d); P.y -= 2.5 * tt * tt;
    Q.copy(P).addScaledVector(T, -(0.04 + 0.42 * k * k));
    M.line([Q.clone(), P.clone()], [0.012 + 0.012 * k, 0.006], [L.col, L.core], L.alpha * (0.4 + 0.6 * k));
  }
};

// five thin lines across the blade, staggered
B.strands = function (M, S) {
  const L = S.look, R = [1.0, 0.9, 0.8, 0.68, 0.56], TM = [1.35, 1.15, 0.95, 0.8, 0.62], LG = [0, 14, 28, 40, 54], WM = [1.35, 1, 0.9, 0.75, 0.6];
  const C = [L.core, L.col, L.pale, L.col, L.shade];
  const P = V3();
  for (let j = 0; j < R.length; j++) {
    const vis = visible(S, LG[j], TM[j]), st = [];
    for (const {e, u} of vis) {
      const hw = M.lw * (0.012 + e.w * 0.045) * WM[j] * Math.pow(1 - u, 0.8) * headT(u, 0.1);
      // radius from the grip along this blade: the outer strand sits ON the edge, the inner ones down the blade
      along(e, R[j] * (1 - 0) , P);
      const Pn = P.clone().addScaledVector(e.R, (1 - R[j]) * e.w * 0.6);   // pulled a little toward the band so they bunch
      st.push([Pn.clone().addScaledVector(e.R, hw), Pn.clone().addScaledVector(e.R, -hw), C[j], L.alpha * (1 - 0.35 * u)]);
    }
    M.inkStrip(st, 0.012, L.ink, 0.8); M.strip(st);
  }
};

// needle-ended fat smear with cel bands + ink speed slits
B.smear = function (M, S) {
  const L = S.look, vis = visible(S, 0, 1);
  if (vis.length < 2) return;
  const bands = [[0, Math.max(0.06, L.coreW * 0.4), L.core], [Math.max(0.06, L.coreW * 0.4), 0.55, L.col], [0.55, 0.84, L.shade], [0.84, 1, L.shade.clone().multiplyScalar(0.6)]];
  const prof = u => Math.pow(Math.sin(Math.PI * cl(u, 0, 1)), 0.65);
  const outline = [];
  for (const {e, u} of vis) outline.push([e.O, e.O.clone().addScaledVector(e.R, -e.w * 1.75 * prof(u)), L.ink, L.alpha]);
  M.inkStrip(outline, 0.024, L.ink, 0.9);
  for (const b of bands) {
    const st = [];
    for (const {e, u} of vis) { const W = e.w * 1.75 * prof(u); st.push([e.O.clone().addScaledVector(e.R, -W * b[0]), e.O.clone().addScaledVector(e.R, -W * b[1]), b[2], L.alpha * (b[0] > 0.8 ? 0.7 : 1)]); }
    M.strip(st);
  }
  // two ink slits along the body (shorter than the smear, staggered)
  [[0.62, 0.12, 0.62], [0.76, 0.28, 0.82]].forEach(s => {
    const pts = [], W = [];
    for (const {e, u} of vis) { if (u < s[1] || u > s[2]) continue; const k = Math.sin(Math.PI * (u - s[1]) / (s[2] - s[1]));
      pts.push(e.O.clone().addScaledVector(e.R, -e.w * 1.75 * prof(u) * s[0])); W.push(0.004 + e.w * 0.035 * k); }
    if (pts.length > 1) M.line(pts, W, L.ink, L.alpha * 0.9);
  });
};

// spin ring: >= 240 deg closes into a spinning ring flying outward; else the arc is thrown outward from the pivot
B.ring = function (M, S) {
  const L = S.look, E = S.E; if (E.length < 2) return;
  const ended = S.endT >= 0, ea = ended ? S.now - S.endT : 0, ex = easeOut(ea / 360);
  // the swing's own pivot (mean grip) and sweep
  const C = V3(), Nm = V3(); let sweep = 0, rad = 0, wm = 0, n = 0; const a = V3(), b = V3();
  const vis0 = visible(S, 0, 1.6, true); if (vis0.length < 2) return;
  for (const {e} of vis0) { C.add(e.G); Nm.add(e.N); n++; }
  C.divideScalar(n); Nm.normalize(); if (Nm.lengthSq() < 0.5) Nm.set(0, 1, 0);
  for (let k = 1; k < vis0.length; k++) { a.copy(vis0[k - 1].e.O).sub(C); b.copy(vis0[k].e.O).sub(C); sweep += a.angleTo(b); }
  for (const {e} of vis0) { rad += e.O.distanceTo(C); wm += e.w; } rad /= n; wm /= n;
  const closed = sweep >= 240 * Math.PI / 180;
  if (closed && ended) {
    // full ring in the swing plane, spinning on in the swing's direction while it flies out and thins
    const e1 = a.copy(vis0[0].e.O).sub(C); e1.addScaledVector(Nm, -e1.dot(Nm)).normalize(); const e2 = V3().crossVectors(Nm, e1);
    const spin = (vis0.length > 1 ? Math.sign(V3().subVectors(vis0[0].e.O, vis0[1].e.O).dot(e2)) || 1 : 1) * ex * 2.2;
    const R0 = rad * (1 + 0.75 * ex), W = Math.max(0.03, wm * 0.9 * (1 - 0.75 * ex)), al = L.alpha * (1 - sm(0.45, 1, ea / 380)), seg = 72;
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
  const vis = ended ? vis0 : visible(S, 0, 1.6), st = [], core = [];
  for (const {e, u} of vis) {
    const k = 1 + 0.6 * ex, O = C.clone().addScaledVector(V3().subVectors(e.O, C), k);
    const W = e.w * Math.pow(1 - u, 0.6) * headT(u, 0.05) * (1 - 0.65 * ex), al = L.alpha * (1 - sm(0.3, 1, ea / 380));
    st.push([O, O.clone().addScaledVector(e.R, -W), L.col, al]); core.push([O, O.clone().addScaledVector(e.R, -W * Math.max(0.12, L.coreW)), L.core, al]);
  }
  M.inkStrip(st, 0.02, L.ink, 0.8); M.strip(st); M.strip(core);
};

// whole swept area flashes as a sheet with radial streaks + a rim
B.fan = function (M, S) {
  const L = S.look, vis = visible(S, 0, 1); if (vis.length < 2) return;
  const sheet = [], rim = [], P = V3();
  for (const {e, u} of vis) {
    along(e, 0.22, P); const fl = cl(1 - e.age / 60, 0, 1);
    sheet.push([e.O, P.clone(), fl > 0 ? mixW(L.col, 0.6 * fl) : L.col, L.alpha * (0.42 + 0.4 * fl) * Math.pow(1 - u, 1.3) * headT(u, 0.03)]);
    const rw = M.lw * (0.025 + e.w * 0.22) * Math.pow(1 - u, 0.7) * headT(u, 0.05);
    rim.push([e.O, e.O.clone().addScaledVector(e.R, -rw), u < 0.4 ? L.core : L.pale, L.alpha]);
  }
  M.strip(sheet); M.inkStrip(rim, 0.016, L.ink, 0.85); M.strip(rim);
  // radial streaks, hilt-side to the edge, on a seeded third of the samples
  for (const {e, u, i} of vis) {
    if (u > 0.7 || hash(i, S.seed + 5) > 0.3) continue;
    const s0 = 0.3 + 0.35 * hash(i, S.seed + 7);
    M.line([along(e, s0), e.O.clone().addScaledVector(e.R, 0.05 + 0.25 * hash(i, S.seed + 9))], [0.004, 0.012 * (1 - u)], i % 2 ? L.core : L.col, L.alpha * (1 - u / 0.7));
  }
};

// straight sharp chords with gaps, re-cut every 2 frames while live
B.angular = function (M, S) {
  const L = S.look, vis = visible(S, 0, 1); if (vis.length < 3) return;
  const cum = [0]; for (let k = 1; k < vis.length; k++) cum.push(cum[k - 1] + vis[k].e.O.distanceTo(vis[k - 1].e.O));
  const tot = cum[cum.length - 1]; if (tot < 0.05) return;
  const frame = Math.floor((S.endT >= 0 ? S.endT : S.now) / 33), sd = S.seed * 31 + frame;
  const nseg = Math.max(2, Math.min(7, Math.round(tot / 0.55)));
  // key points along the arc (equal length, jittered), each with its width + inward dir
  const at = s => { let k = 1; while (k < cum.length - 1 && cum[k] < s) k++; const f = cl((s - cum[k - 1]) / Math.max(1e-6, cum[k] - cum[k - 1]), 0, 1);
    const A = vis[k - 1], Bv = vis[k]; return {P: A.e.O.clone().lerp(Bv.e.O, f), R: A.e.R.clone().lerp(Bv.e.R, f).normalize(), w: A.e.w + (Bv.e.w - A.e.w) * f, u: A.u + (Bv.u - A.u) * f}; };
  const keys = [];
  for (let j = 0; j <= nseg; j++) { const s = tot * Math.min(1, (j + (j > 0 && j < nseg ? (hash(j, sd) - 0.5) * 0.4 : 0)) / nseg), K = at(s);
    K.P.addScaledVector(K.R, (hash(j, sd + 1) - 0.5) * K.w * 0.35); keys.push(K); }
  for (let j = 0; j < nseg; j++) {
    const A = keys[j], Bk = keys[j + 1], g = 0.07, a = A.P.clone().lerp(Bk.P, g), b = A.P.clone().lerp(Bk.P, 1 - g);
    const um = (A.u + Bk.u) / 2, R = A.R.clone().add(Bk.R).normalize(), w = (A.w + Bk.w) / 2 * 1.05 * Math.pow(1 - um, 0.7) * (0.65 + 0.6 * hash(j, sd + 2)) * headT(um, 0.04);
    if (w < 0.004) continue;
    const mid = a.clone().lerp(b, 0.35 + 0.3 * hash(j, sd + 3)), inn = mid.clone().addScaledVector(R, -w), out = mid.clone().addScaledVector(R, w * 0.18);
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

// thin arc, then a needle streak shoots on past the end of the swing (+ a short one backward), hangs, collapses forward
B.streak = function (M, S) {
  const L = S.look, vis = visible(S, 0, 1);
  if (vis.length > 1) {
    const st = [], core = [];
    for (const {e, u} of vis) { const W = e.w * 0.45 * M.lw * Math.pow(1 - u, 0.6) * headT(u, 0.05);
      st.push([e.O, e.O.clone().addScaledVector(e.R, -W), L.col, L.alpha]); core.push([e.O, e.O.clone().addScaledVector(e.R, -W * Math.max(0.3, L.coreW)), L.core, L.alpha]); }
    M.inkStrip(st, 0.014, L.ink, 0.85); M.strip(st); M.strip(core);
  }
  if (S.endT < 0 || S.E.length < 3) return;
  const ea = S.now - S.endT, E = S.E, n = E.length;
  let len = 0, wm = 0; for (let k = 1; k < n; k++) len += E[k].O.distanceTo(E[k - 1].O); for (const e of E) wm += e.w; wm /= n;
  const Ls = cl(len * 1.2, 1.8, 5);
  const shoot = (O, T, Lk, dl) => {
    const g2 = easeOut((ea - dl) / 70), c2 = sm(150 + dl, 420 + dl, ea); if (g2 <= 0 || c2 >= 1) return;
    const A = O.clone().addScaledVector(T, Lk * c2), Bp = O.clone().addScaledVector(T, Lk * g2), w0 = Math.max(0.012, wm * 0.075) * (1 - 0.5 * c2), al = L.alpha * (1 - c2 * 0.5);
    const pts = [], W = [], Wc = []; for (let k = 0; k <= 12; k++) { const f = k / 12; pts.push(A.clone().lerp(Bp, f)); W.push(w0 * Math.pow(1 - f, 0.8) + 0.003); Wc.push((w0 * Math.pow(1 - f, 0.8)) * 0.4 + 0.002); }
    M.line(pts, W.map(w => w + 0.01), L.ink, al * 0.85); M.line(pts, W, L.col, al); M.line(pts, Wc, L.core, al);
  };
  const T1 = E[n - 1].O.clone().sub(E[n - 3].O); if (T1.lengthSq() > 1e-10) shoot(E[n - 1].O, T1.normalize(), Ls, 0);
  const T0 = E[0].O.clone().sub(E[2].O); if (T0.lengthSq() > 1e-10) shoot(E[0].O, T0.normalize(), Ls * 0.38, 40);
};

// manga motion lines spreading apart
B.wake = function (M, S) {
  const L = S.look, cols = [L.ink, L.col, L.core, L.col, L.pale, L.ink, L.col, L.core, L.shade, L.col, L.pale];
  for (let j = 0; j < 11; j++) {
    const rf = 0.4 + 0.78 * hash(j, S.seed + 21), tm = 0.45 + 0.95 * hash(j, S.seed + 23), lg = 70 * hash(j, S.seed + 25), wd = 0.006 + 0.014 * hash(j, S.seed + 27);
    const vis = visible(S, lg, tm); if (vis.length < 2) continue;
    const pts = [], W = [], A = [], P = V3();
    for (const {e, u} of vis) {
      along(e, 1, P).addScaledVector(e.R, -(1 - rf) * e.O.distanceTo(e.G));   // radius rf of grip -> edge (past the edge for rf > 1)
      P.addScaledVector(e.R, 0.55 * u * (rf - 0.75)).addScaledVector(e.N, 0.2 * u * (hash(j, S.seed + 29) - 0.5));
      pts.push(P.clone()); W.push(wd * Math.sin(Math.PI * cl(u, 0, 1) * 0.85 + 0.15)); A.push(L.alpha * (1 - u * 0.5));
    }
    M.line(pts, W, cols[j], A);
  }
};

// whip crescent whose tail rolls into a tightening spiral
B.curl = function (M, S) {
  const L = S.look, vis = visible(S, 0, 1.25); if (vis.length < 3) return;
  const ended = S.endT >= 0, ea = ended ? S.now - S.endT : 0;
  const N = vis[0].e.N.clone(); const e1 = vis[0].e.O.clone().sub(vis[1].e.O); e1.addScaledVector(N, -e1.dot(N)); if (e1.lengthSq() < 1e-10) return; e1.normalize();
  const e2 = V3().crossVectors(N, e1);
  // 2D path (newest first) and its own turning
  const xy = vis.map(v => { const d = v.e.O.clone().sub(vis[0].e.O); return [d.dot(e1), d.dot(e2)]; });
  let turn = 0; const hd = [];
  for (let k = 1; k < xy.length; k++) hd.push(Math.atan2(xy[k][1] - xy[k - 1][1], xy[k][0] - xy[k - 1][0]));
  for (let k = 1; k < hd.length; k++) { let d = hd[k] - hd[k - 1]; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; turn += d; }
  const sg = turn >= 0 ? 1 : -1, K = Math.PI * 2.4 * (1 + 0.5 * sm(0, 260, ea));
  const Q = [[0, 0]]; let acc = 0;
  for (let k = 1; k < xy.length; k++) {
    const u = vis[k].u, c = sm(0.35, 1, u), l = Math.hypot(xy[k][0] - xy[k - 1][0], xy[k][1] - xy[k - 1][1]) * (1 - 0.55 * c);
    acc = sg * K * c * c; const h = hd[k - 1] + acc;
    Q.push([Q[k - 1][0] + Math.cos(h) * l, Q[k - 1][1] + Math.sin(h) * l]);
  }
  const to3 = p => vis[0].e.O.clone().addScaledVector(e1, p[0]).addScaledVector(e2, p[1]);
  const st = [], core = [], shade = [], al = L.alpha * (1 - sm(0, 260, ea));
  for (let k = 0; k < Q.length; k++) {
    const a = Q[Math.max(0, k - 1)], b = Q[Math.min(Q.length - 1, k + 1)], tx = b[0] - a[0], ty = b[1] - a[1], tl = Math.hypot(tx, ty) || 1;
    const nx = -ty / tl * sg, ny = tx / tl * sg;   // toward the inside of the curl
    const u = vis[k].u, W = vis[k].e.w * 1.1 * Math.pow(1 - u, 0.55) * headT(u, 0.05);
    const O = to3(Q[k]), I = to3([Q[k][0] + nx * W, Q[k][1] + ny * W]);
    st.push([O, I, L.col, al]); core.push([O, O.clone().lerp(I, Math.max(0.12, L.coreW * 0.6)), L.core, al]); shade.push([O.clone().lerp(I, 0.6), I, L.shade, al]);
  }
  M.inkStrip(st, 0.02, L.ink, 0.85); M.strip(st); M.strip(shade); M.strip(core);
};

// redrawn on threes: a fresh held drawing every 50 ms, the previous one left as a ghost
B.stepped = function (M, S) {
  const L = S.look, HOLD = 50, now = S.now, K = Math.floor(now / HOLD);
  const draw = (k, ghost) => {
    const Tk = k * HOLD, sd = S.seed * 13 + k, wk = 0.8 + 0.5 * hash(k, S.seed + 41), push = (hash(k, S.seed + 43) - 0.5) * 0.12;
    const st = [], core = [], shade = [];
    for (let i = S.E.length - 1; i >= 0; i--) {
      const e = S.E[i]; if (e.t > Tk) continue; const u = (Tk - e.t - S.lag) / S.trail; if (u < 0) continue; if (u >= 1) break;
      const O = e.O.clone().addScaledVector(e.R, push), W = e.w * wk * (u < 0.82 ? 1 - u * 0.35 : (1 - u) / 0.18 * 0.71) * headT(u, 0.04);
      const I = O.clone().addScaledVector(e.R, -W);
      st.push([O, I, ghost ? L.col : L.col, ghost ? L.alpha * 0.32 : L.alpha]);
      if (!ghost) { core.push([O, O.clone().lerp(I, Math.max(0.12, L.coreW)), L.core, L.alpha]); shade.push([O.clone().lerp(I, 0.62), I, L.shade, L.alpha]); }
    }
    void sd;
    if (!ghost) M.inkStrip(st, 0.026, L.ink, 0.95);
    M.strip(st); if (!ghost) { M.strip(shade); M.strip(core); }
  };
  draw(K - 1, true); draw(K, false);
};

// the band width only changes once per game tick (sub-steps share it): smooth it along the stroke so inner edges never stair-step
function smoothW(E) {
  if (E.length < 3) return; const w = E.map(e => e.w);
  for (let p = 0; p < 3; p++) for (let i = 1; i < w.length - 1; i++) w[i] = (w[i - 1] + 2 * w[i] + w[i + 1]) / 4;
  E.forEach((e, i) => { if (e.w > 1e-6) { e.I = e.O.clone().addScaledVector(e.R, -w[i]); e.w = w[i]; } });
}
function build(style, M, S) { const f = B[style]; if (!f) return; smoothW(S.E); f(M, S); }
G.SLASHFX3D = {STYLES, NAMES, EXTRA, SlashMesh, build};
})(window);

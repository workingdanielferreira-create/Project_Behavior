'use strict';
/* Garment fitting + cloth (V3, Daniel 2026-12-24: "one piece of clothing on any character, without destroying the mesh").
   Used by char3d.js in Character Studio 3D and the game. README "Fitted wardrobe".

   Every wardrobe piece is cut on a known body (its reference: the MakeHuman bodies in bases/wardrobe/_body, or the UBC
   bodies for the old wardrobe). Putting a piece on a character:
   1. gfWrap      the REFERENCE BODY (not the garment) is carried onto the character by the joints, then laid onto the
                  character's skin with a smooth non-rigid fit. Done once per body + reference and kept.
   2. gfGarment   the garment follows the body it was cut on: each of its points takes the move of the skin near it, the
                  loose parts a wider average, so folds, collars and seams keep their shape. Its skin weights come from
                  the character's own skin under it, so it bends exactly like the body.
   3. gfPlace     after every body change: slider moves followed, the user's placement (move / turn / size / stretch /
                  tightness), then pushed out of the skin and out of the layers under it.
   4. gfUnder     which skin lies under cloth. THE BODY MESH IS NEVER CHANGED: no triangle, point or weight. The covered
                  skin is only DRAWN a little deeper (vertex shader), so cloth wins where the two nearly touch.
   5. cloth       the free part of skirts, dresses, robes is simulated (position based cloth on its own points: stretch,
                  bend, how far it may leave the body, legs pushed out of it); the result is added after skinning.
   Units: metres in the body's model space. */

/* ------------------------------------------------------------------ a surface that answers "what is closest" ---- */
class GfSurf {
  constructor(P, N, I, cell) {
    this.P = P; this.N = N; this.I = I; const nt = I.length / 3; let el = 0, en = 0; if (!cell) for (let t = 0, st = Math.max(1, Math.floor(nt / 3000)); t < nt; t += st) { const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3; el += Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]); en++; }
    const c = this.c = cell || Math.max(.01, Math.min(.025, en ? el / en * 2 : .025));   // a dense body: smaller cells, fewer triangles looked at
    const lo = this.lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (let i = 0; i < I.length; i++) for (let a = 0; a < 3; a++) { const v = P[I[i] * 3 + a]; if (v < lo[a]) lo[a] = v; if (v > hi[a]) hi[a] = v; }
    if (!nt) { this.d = [1, 1, 1]; this.start = new Uint32Array(2); this.list = new Uint32Array(0); this.lo = [0, 0, 0]; return; }
    const d = this.d = [0, 1, 2].map(a => Math.max(1, Math.ceil((hi[a] - lo[a]) / c + .01))), n = d[0] * d[1] * d[2], cnt = new Uint32Array(n + 1);
    const box = (t, f) => { const r = []; for (let a = 0; a < 3; a++) { const x = P[I[t * 3] * 3 + a], y = P[I[t * 3 + 1] * 3 + a], z = P[I[t * 3 + 2] * 3 + a];
        r.push(Math.min(d[a] - 1, Math.floor((Math.min(x, y, z) - lo[a]) / c)), Math.min(d[a] - 1, Math.floor((Math.max(x, y, z) - lo[a]) / c))); }
      for (let i = r[0]; i <= r[1]; i++) for (let j = r[2]; j <= r[3]; j++) for (let k = r[4]; k <= r[5]; k++) f((i * d[1] + j) * d[2] + k); };
    for (let t = 0; t < nt; t++) box(t, q => { cnt[q + 1]++; });
    for (let i = 0; i < n; i++) cnt[i + 1] += cnt[i];
    this.start = cnt; const at = cnt.slice(), L = this.list = new Uint32Array(cnt[n]); for (let t = 0; t < nt; t++) box(t, q => { L[at[q]++] = t; });
    this.seen = new Uint32Array(nt); this.tick = 0; this.o = {t: -1, d: 0, u: 0, v: 0, w: 0, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0}; this.b = [0, 0, 0]; }
  /* nearest point within R whose face looks the same way as (ax, ay, az) by at least md (md <= -1 = any). null = none.
     mask = only faces of these body regions (this.g: gfRegions; 0 / none = all).
     The answer object is reused. */
  near(x, y, z, R, ax, ay, az, md, mask) {
    if (!this.list.length) return null; const {P, N, I, c, lo, d, start, list, seen, o, b, g} = this, mk = g && mask || 0, any = !(md > -1), T = ++this.tick;
    const ci = Math.floor((x - lo[0]) / c), cj = Math.floor((y - lo[1]) / c), ck = Math.floor((z - lo[2]) / c), rm = Math.ceil(R / c) + 1; let best = R * R, bt = -1, bu = 0, bv = 0, bw = 0;
    // outside the grid: start at the first shell that touches it
    const out = Math.max(0, -ci, ci - d[0] + 1, -cj, cj - d[1] + 1, -ck, ck - d[2] + 1);
    for (let r = out; r <= rm; r++) { if (r > 1 && (r - 1) * c * (r - 1) * c > best) break;
      const i0 = Math.max(0, ci - r), i1 = Math.min(d[0] - 1, ci + r), j0 = Math.max(0, cj - r), j1 = Math.min(d[1] - 1, cj + r), k0 = ck - r, k1 = ck + r;
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const edge = i === ci - r || i === ci + r || j === cj - r || j === cj + r, st = edge ? 1 : Math.max(1, k1 - k0);
        for (let k = k0; k <= k1; k += st) { if (k < 0 || k >= d[2]) continue; const q = (i * d[1] + j) * d[2] + k;
          for (let e = start[q]; e < start[q + 1]; e++) { const t = list[e]; if (seen[t] === T) continue; seen[t] = T; if (mk && !(g[t] & mk)) continue;
            const A = I[t * 3], B = I[t * 3 + 1], C = I[t * 3 + 2];
            if (!any && (N[A * 3] + N[B * 3] + N[C * 3]) * ax + (N[A * 3 + 1] + N[B * 3 + 1] + N[C * 3 + 1]) * ay + (N[A * 3 + 2] + N[B * 3 + 2] + N[C * 3 + 2]) * az < md * 3) continue;
            const D = gfTri(P, A * 3, B * 3, C * 3, x, y, z, b); if (D < best) { best = D; bt = t; bu = b[0]; bv = b[1]; bw = b[2]; } } } } }
    if (bt < 0) return null; const A = I[bt * 3] * 3, B = I[bt * 3 + 1] * 3, C = I[bt * 3 + 2] * 3;
    o.t = bt; o.d = Math.sqrt(best); o.u = bu; o.v = bv; o.w = bw;
    o.x = P[A] * bu + P[B] * bv + P[C] * bw; o.y = P[A + 1] * bu + P[B + 1] * bv + P[C + 1] * bw; o.z = P[A + 2] * bu + P[B + 2] * bv + P[C + 2] * bw;
    const nx = N[A] * bu + N[B] * bv + N[C] * bw, ny = N[A + 1] * bu + N[B + 1] * bv + N[C + 1] * bw, nz = N[A + 2] * bu + N[B + 2] * bv + N[C + 2] * bw, l = Math.hypot(nx, ny, nz) || 1;
    o.nx = nx / l; o.ny = ny / l; o.nz = nz / l; return o; } }
/* squared distance point - triangle, weights of the closest point in b (Ericson) */
function gfTri(P, A, B, C, x, y, z, b) {
  const ax = P[A], ay = P[A + 1], az = P[A + 2], abx = P[B] - ax, aby = P[B + 1] - ay, abz = P[B + 2] - az, acx = P[C] - ax, acy = P[C + 1] - ay, acz = P[C + 2] - az, apx = x - ax, apy = y - ay, apz = z - az;
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz; let v, w;
  if (d1 <= 0 && d2 <= 0) { v = 0; w = 0; } else {
    const bpx = x - P[B], bpy = y - P[B + 1], bpz = z - P[B + 2], d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
    if (d3 >= 0 && d4 <= d3) { v = 1; w = 0; } else {
      const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) { v = d1 / (d1 - d3 || 1e-20); w = 0; } else {
        const cpx = x - P[C], cpy = y - P[C + 1], cpz = z - P[C + 2], d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
        if (d6 >= 0 && d5 <= d6) { v = 0; w = 1; } else {
          const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) { v = 0; w = d2 / (d2 - d6 || 1e-20); } else {
            const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { w = (d4 - d3) / (d4 - d3 + d5 - d6 || 1e-20); v = 1 - w; } else {
              const q = 1 / (va + vb + vc || 1e-20); v = vb * q; w = vc * q; } } } } } }
  b[0] = 1 - v - w; b[1] = v; b[2] = w; const ex = abx * v + acx * w - apx, ey = aby * v + acy * w - apy, ez = abz * v + acz * w - apz; return ex * ex + ey * ey + ez * ez; }

/* ------------------------------------------------------------------ small mesh tools ---------------------------- */
const gfS = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/* points split at texture seams share a place: id[i] = the first point there */
function gfWeld(P) { const n = P.length / 3, m = new Map(), id = new Uint32Array(n);
  for (let i = 0; i < n; i++) { const k = Math.round(P[i * 3] * 2e4) + ',' + Math.round(P[i * 3 + 1] * 2e4) + ',' + Math.round(P[i * 3 + 2] * 2e4), q = m.get(k); if (q === undefined) { m.set(k, i); id[i] = i; } else id[i] = q; }
  return id; }
/* neighbour lists (CSR) over the welded points */
function gfAdj(n, I, id) { const S = Array.from({length: n}, () => null); const add = (a, b) => { (S[a] = S[a] || new Set()).add(b); };
  for (let t = 0; t < I.length; t += 3) { const a = id[I[t]], b = id[I[t + 1]], c = id[I[t + 2]]; if (a !== b) { add(a, b); add(b, a); } if (b !== c) { add(b, c); add(c, b); } if (a !== c) { add(a, c); add(c, a); } }
  const st = new Uint32Array(n + 1); for (let i = 0; i < n; i++) st[i + 1] = st[i] + (S[i] ? S[i].size : 0); const L = new Uint32Array(st[n]); for (let i = 0, k = 0; i < n; i++) if (S[i]) for (const j of S[i]) L[k++] = j; return {st, L}; }
function gfNormals(P, I, id, out) { const n = P.length / 3, N = out || new Float32Array(n * 3); N.fill(0);
  for (let t = 0; t < I.length; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (let e = 0; e < 3; e++) { const k = id[I[t + e]] * 3; N[k] += x; N[k + 1] += y; N[k + 2] += z; } }
  for (let i = 0; i < n; i++) if (id[i] === i) { const l = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1; N[i * 3] /= l; N[i * 3 + 1] /= l; N[i * 3 + 2] /= l; }
  for (let i = 0; i < n; i++) if (id[i] !== i) { const k = id[i] * 3; N[i * 3] = N[k]; N[i * 3 + 1] = N[k + 1]; N[i * 3 + 2] = N[k + 2]; } return N; }
/* average a field (dim numbers a point) over the neighbours, rounds times; am[i] = how much (0 keeps it), null = 1 */
function gfSmooth(F, dim, id, A, rounds, am) { const n = id.length, G = new Float32Array(F.length);
  for (let r = 0; r < rounds; r++) { G.set(F); for (let i = 0; i < n; i++) { if (id[i] !== i) continue; const a = am ? am[i] : 1, s = A.st[i], e = A.st[i + 1]; if (!(a > 0) || e === s) continue;
      for (let k = 0; k < dim; k++) { let q = 0; for (let j = s; j < e; j++) q += G[A.L[j] * dim + k]; F[i * dim + k] += ((q / (e - s)) - G[i * dim + k]) * a; } } }
  for (let i = 0; i < n; i++) if (id[i] !== i) for (let k = 0; k < dim; k++) F[i * dim + k] = F[id[i] * dim + k]; return F; }
/* nearest-points lookup by grid (points, not faces) */
function gfPts(P, cell, use) { const G = new Map(), key = (a, b, c) => (a + 512) * 1048576 + (b + 512) * 1024 + c + 512, f = Math.floor;
  for (let i = 0; i < P.length / 3; i++) { if (use && !use[i]) continue; const k = key(f(P[i * 3] / cell), f(P[i * 3 + 1] / cell), f(P[i * 3 + 2] / cell)); let l = G.get(k); if (!l) G.set(k, l = []); l.push(i); }
  return (x, y, z, R, fn) => { const r = Math.ceil(R / cell), a0 = f(x / cell), b0 = f(y / cell), c0 = f(z / cell), R2 = R * R;
    for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) for (let c = -r; c <= r; c++) { const l = G.get(key(a0 + a, b0 + b, c0 + c)); if (l) for (const i of l) { const dx = P[i * 3] - x, dy = P[i * 3 + 1] - y, dz = P[i * 3 + 2] - z, d = dx * dx + dy * dy + dz * dz; if (d <= R2) fn(i, d); } } }; }

/* body regions (bits): an arm hanging by the side is close to the ribs, the thighs touch each other; cloth of one is never
   fitted to or pushed out of the other. A point belongs to every region that moves a quarter of it */
const GF_REG = {trunk: 1, head: 2, LA: 4, RA: 8, LL: 16, RL: 32};
const gfRegion = c => /^Left(Arm|ForeArm|Hand)/.test(c) ? 4 : /^Right(Arm|ForeArm|Hand)/.test(c) ? 8 : /^Left(UpLeg|Leg|Foot|Toe)/.test(c) ? 16 : /^Right(UpLeg|Leg|Foot|Toe)/.test(c) ? 32 : /^(Head|Neck)/.test(c) ? 3 : 1;
function gfPtRegions(n, reg, bone, wt) { const out = new Uint8Array(n), s = new Float32Array(6); for (let i = 0; i < n; i++) { s.fill(0); for (let k = 0; k < 4; k++) { const w = wt(i, k); if (w) { const r = reg[bone(i, k)]; for (let b = 0; b < 6; b++) if (r & 1 << b) s[b] += w; } } let m = 0; for (let b = 0; b < 6; b++) if (s[b] > .25) m |= 1 << b; out[i] = m || 63; } return out; }
const gfTriRegions = (I, pr) => { const g = new Uint8Array(I.length / 3); for (let t = 0; t < g.length; t++) g[t] = pr[I[t * 3]] | pr[I[t * 3 + 1]] | pr[I[t * 3 + 2]]; return g; };

/* ------------------------------------------------------------------ the reference bodies ------------------------- */
const GF_BODY = {Female: 'bases/wardrobe/_body/Female.glb', Male: 'bases/wardrobe/_body/Male.glb'};
const GF_REFS = {};   // path -> Promise (read once per page)
function gfRef(load, path) { if (!GF_REFS[path]) GF_REFS[path] = c3dGltf(load, path).then(gl => { const sc = gl.scene; sc.updateMatrixWorld(true);
    let o = null; sc.traverse(x => { if (x.isSkinnedMesh && (!o || x.geometry.attributes.position.count > o.geometry.attributes.position.count)) o = x; });
    const J = {}, up = {}; sc.traverse(b => { if (b.isBone || /_End$/.test(b.name)) { const c = rtCanon(b.name); if (!J[c]) { J[c] = new THREE.Vector3().setFromMatrixPosition(b.matrixWorld); if (b.parent) up[c] = rtCanon(b.parent.name); } } });
    const g = o.geometry, n = g.attributes.position.count, P = new Float32Array(n * 3), v = new THREE.Vector3();
    for (let i = 0; i < n; i++) v.fromBufferAttribute(g.attributes.position, i).applyMatrix4(o.bindMatrix).toArray(P, i * 3);
    const I = g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({length: n}, (_, i) => i), id = gfWeld(P);
    const names = o.skeleton.bones.map(b => rtCanon(b.name)), si = c3dPlain(g.attributes.skinIndex).array, sw = c3dPlain(g.attributes.skinWeight, true).array, A = gfAdj(n, I, id), reg = gfPtRegions(n, names.map(gfRegion), (i, k) => si[i * 4 + k], (i, k) => sw[i * 4 + k]);
    return {path, P, I, id, n, N: gfNormals(P, I, id), A, J, up, names, si, sw, reg}; });
  GF_REFS[path].catch(() => { delete GF_REFS[path]; }); return GF_REFS[path]; }

/* ------------------------------------------------------------------ the character's own skin --------------------- */
/* what the model's own pieces are, by their names (a VRoid body keeps its clothes as materials of the body mesh);
   underwear is never taken off for you */
const GF_OWN = [['hair', /hair/i], ['feet', /toenail|shoe|boot|sandal|sneaker/i], ['socks', /sock|stocking/i], ['legs', /bottoms|pants|trouser|jeans|shorts|legging/i], ['skirt', /skirt/i],
  ['torso', /tops?(_|\b)|shirt|jacket|coat|dress|onepiece|vest|hoodie|tanktop|accessory_/i], ['head', /bandana|helmet|_hat/i]];
function gfOwnSlot(m) { if (m.mesh.userData.rfBaseMesh) return ''; const s = m.name + ' ' + (m.mesh.material.name || ''); for (const [k, re] of GF_OWN) if (re.test(s)) return k; return ''; }
const GF_NOT_SKIN = /teeth|tooth|tongue|mouth|iris|pupil|sclera|eye|toenail|fingernail|lash|brow/i;
/* the skin garments sit on, as the unedited skeleton wears it (model space): points, faces, 4 weights a point (bones
   as an index into B.bones). Kept until the body itself changes */
function gfBody(ch) { if (ch.gfB) return ch.gfB; let list = c3dCoverSet(ch).filter(m => !gfOwnSlot(m) && !GF_NOT_SKIN.test(m.mesh.material.name || ''));
  if (!list.length) list = c3dCoverSet(ch).slice(); const hd = c3dHeadMesh(ch); if (hd && list.indexOf(hd) < 0) list.push(hd);
  const base = c3dFitRef(ch), bones = [], bi = new Map(), Ps = [], Ws = [], Is = [], parts = []; let n = 0;
  const idx = b => { let k = bi.get(b); if (k === undefined) { k = bones.length; bones.push(b); bi.set(b, k); } return k; };
  list.forEach(m => { const o = m.mesh, U = o.userData.c3d, g = o.geometry, k = U.src.pos.length / 3, W = new Float32Array(k * 8), ix = (g.userData.rfAllIndex || g.index), I = ix ? ix.array : Uint32Array.from({length: k}, (_, i) => i);
    Ps.push(c3dNeutral(ch, o, null)); for (let i = 0; i < k * 4; i++) { const w = U.src.sw[i], j = U.src.si[i]; W[i * 2] = w && j < U.n0 ? idx(o.skeleton.bones[j]) : 0; W[i * 2 + 1] = j < U.n0 ? w : 0; }
    Ws.push(W); Is.push([I, n]); parts.push({m, at: n, n: k}); n += k; });
  const P = new Float32Array(n * 3), W = new Float32Array(n * 8); { let at = 0; Ps.forEach((a, i) => { P.set(a, at * 3); W.set(Ws[i], at * 8); at += a.length / 3; }); }
  // the chest skin under a breast set of its own is not what cloth lies on (char3d.js c3dFitRef)
  const far = new Uint8Array(n); if (base && base.far) parts.forEach(p => { const at = base.at.get(p.m.mesh); if (at != null && !p.m.mesh.userData.rfBaseMesh) for (let i = 0; i < p.n; i++) far[p.at + i] = base.far[at + i]; });
  const I = []; Is.forEach(([a, at]) => { for (let t = 0; t < a.length; t += 3) { const x = a[t] + at, y = a[t + 1] + at, z = a[t + 2] + at; if (far[x] && far[y] && far[z]) continue; I.push(x, y, z); } });
  const Ia = Uint32Array.from(I), id = gfWeld(P), N = gfNormals(P, Ia, id), T = {}; ch.W0.forEach((m, b) => { const c = rtCanon(b.name); if (!T[c] && !b.userData.rtOwn) T[c] = new THREE.Vector3().setFromMatrixPosition(m); });
  const B = ch.gfB = {n, P, N, I: Ia, id, W, bones, bi, parts, T, idx, surf: null, wraps: {}}; B.surf = new GfSurf(P, N, Ia); const rg = bones.map(b => gfRegion(rtCanon(rtRole(b).name))); B.reg = gfPtRegions(n, rg, (i, k) => W[(i * 4 + k) * 2], (i, k) => W[(i * 4 + k) * 2 + 1]); B.triReg = B.surf.g = gfTriRegions(Ia, B.reg); return B; }

/* ------------------------------------------------------------------ 1. the reference body laid onto the character --- */
/* per bone: reference joint -> the character's joint, turned to its bone direction, stretched to its length and flesh */
function gfCarry(R, B) { const J = R.J, T = B.T, up = R.up, M = {}, rot = {}, v = new THREE.Vector3(), q = new THREE.Vector3();
  const kid = c => { const p = RT_CHAIN.find(x => x[0] === c); return p && J[p[1]] && T[p[1]] ? p[1] : null; };
  const thick = (P, wt, JJ) => { const s = {}, c = {}; for (let i = 0; i < P.length / 3; i++) { const nm = wt(i), k = nm && kid(nm); if (!k || !JJ[nm]) continue; const d = q.copy(JJ[k]).sub(JJ[nm]), l = d.lengthSq(); if (l < 1e-8) continue;
      v.fromArray(P, i * 3).sub(JJ[nm]); const t = v.dot(d) / l; if (t < .1 || t > .9) continue; v.addScaledVector(d, -t); (s[nm] = s[nm] || []).push(v.length()); }
    for (const k in s) if (s[k].length > 8) c[k] = s[k].sort((a, b) => a - b)[s[k].length >> 1]; return c; };
  const topR = i => { let b = 0, w = -1; for (let k = 0; k < 4; k++) if (R.sw[i * 4 + k] > w) { w = R.sw[i * 4 + k]; b = R.si[i * 4 + k]; } return R.names[b]; };
  const bn = B.bones.map(b => rtCanon(rtRole(b).name)), topB = i => { let b = 0, w = -1; for (let k = 0; k < 4; k++) if (B.W[(i * 4 + k) * 2 + 1] > w) { w = B.W[(i * 4 + k) * 2 + 1]; b = B.W[(i * 4 + k) * 2]; } return bn[b]; };
  const tR = thick(R.P, topR, J), tB = thick(B.P, topB, T), avg = (c, l) => { let a = 0, n = 0; l.forEach(x => { if (tR[x] && tB[x]) { a += tB[x] / tR[x]; n++; } }); return n ? a / n : 0; };
  /* the trunk moves as ONE piece, hips to shoulders: rigs put their spine joints anywhere, but the hip and shoulder joints
     are where the body has them. y by those two, x / z by the flesh, the middle line leaning with them */
  const mid = (X, a) => X['Left' + a] && X['Right' + a] ? X['Left' + a].clone().add(X['Right' + a]).multiplyScalar(.5) : null, h0 = mid(J, 'UpLeg'), h1 = mid(T, 'UpLeg'), a0 = mid(J, 'Arm'), a1 = mid(T, 'Arm'); let trunk = null;
  /* some rigs put the shoulder joint well under the shoulder: how far, against the reference body, by the top of the flesh there */
  const over = (P, X, a, reg) => { const m = (X.LeftArm.x + X.RightArm.x) / 2, h = Math.abs(X.LeftArm.x - X.RightArm.x) / 2, l = []; for (let i = 0; i < P.length / 3; i++) { if (reg[i] & 2) continue; const x = Math.abs(P[i * 3] - m) / h; if (x > .68 && x < .88 && Math.abs(P[i * 3 + 1] - a.y) < h * 1.2 && Math.abs(P[i * 3 + 2] - a.z) < h * .8) l.push(P[i * 3 + 1]); } if (l.length < 6) return null; l.sort((p, q) => q - p); return l[Math.floor(l.length * .03)] - a.y; };
  const shoulderLow = w => { const p = over(R.P, J, a0, R.reg), q = over(B.P, T, a1, B.reg); if (p == null || q == null) return 0; const e = q - p * w; return Math.sign(e) * Math.min(.12, Math.max(0, Math.abs(e) - .02)); };
  let low = 0; if (h0 && h1 && a0 && a1) { const w = Math.max(.6, Math.min(1.8, avg('', ['Hips', 'Spine', 'Spine1', 'Spine2']) || 1)), ky = (a1.y + (low = shoulderLow(w)) - h1.y) / (a0.y - h0.y), sz = ((a1.z - h1.z) - (a0.z - h0.z) * w) / (a0.y - h0.y);
    trunk = new THREE.Matrix4().set(w, 0, 0, h1.x - h0.x * w, 0, ky, 0, h1.y - h0.y * ky, 0, sz, w, h1.z - h0.z * w - h0.y * sz, 0, 0, 0, 1); }
  // the head: box to box (a chibi head is twice the size of its neck's idea of it)
  const box = (P, top) => { const a = [[], [], []]; for (let i = 0; i < P.length / 3; i++) if (top(i) === 'Head') for (let k = 0; k < 3; k++) a[k].push(P[i * 3 + k]); if (a[0].length < 20) return null; return a.map(l => { l.sort((x, y) => x - y); return [l[Math.floor(l.length * .02)], l[Math.floor(l.length * .98)]]; }); };
  const hR = box(R.P, topR), hB = box(B.P, topB);
  const ht = X => X.Head && X.LeftFoot ? X.Head.y - X.LeftFoot.y : 1.5, kA = ht(T) / ht(J), depth = c => { let d = 0; for (let x = c; up[x]; x = up[x]) d++; return d; };
  Object.keys(J).sort((a, b) => depth(a) - depth(b)).forEach(c => { if (!T[c]) return; const k = kid(c), Q = new THREE.Quaternion(); let len = kA, dir = null;
    if (k) { const a = J[k].clone().sub(J[c]), b = T[k].clone().sub(T[c]); if (a.lengthSq() > 1e-8 && b.lengthSq() > 1e-8) { len = b.length() / a.length(); dir = b.normalize(); Q.setFromUnitVectors(a.normalize(), dir); } }
    else { let p = up[c]; while (p && !rot[p]) p = up[p]; if (p) { Q.copy(rot[p].q); len = rot[p].k; } }
    if (c === 'Head' || c === 'Neck' || c === 'Hips' || /^Spine/.test(c)) Q.identity();
    if (trunk && /^(Hips|Spine\d?|(Left|Right)Shoulder)$/.test(c)) { rot[c] = {q: Q.identity(), k: kA}; M[c] = trunk; const a = c.replace('Shoulder', 'Arm'); if (a !== c && J[a] && T[a]) { v.copy(J[a]).applyMatrix4(trunk); M[c] = new THREE.Matrix4().makeTranslation(T[a].x - v.x, T[a].y + low - v.y, T[a].z - v.z).multiply(trunk); } return; }
    if (/Hand|Foot|Toe/.test(c)) { let p = up[c]; while (p && !rot[p]) p = up[p]; if (/Hand(Thumb|Index|Middle|Ring|Pinky)/.test(c) && p) len = Math.max(.7 * rot[p].k, Math.min(1.4 * rot[p].k, len)); }
    rot[c] = {q: Q, k: len}; const q0 = tR[c] && tB[c] ? tB[c] / tR[c] : 0, th = q0 ? Math.max(.45, Math.min(2.6, q0)) : len, S = new THREE.Matrix4(); if (dir) S.copy(c3dScaleMat(dir, len, th)); else S.makeScale(len, len, len);
    M[c] = new THREE.Matrix4().makeTranslation(T[c].x, T[c].y, T[c].z).multiply(S).multiply(new THREE.Matrix4().makeRotationFromQuaternion(Q)).multiply(new THREE.Matrix4().makeTranslation(-J[c].x, -J[c].y, -J[c].z)); });
  if (hR && hB) { const s = [0, 1, 2].map(k => (hB[k][1] - hB[k][0]) / Math.max(1e-4, hR[k][1] - hR[k][0])), c = (h, k) => (h[k][0] + h[k][1]) / 2;
    M.Head = new THREE.Matrix4().makeTranslation(c(hB, 0), c(hB, 1), c(hB, 2)).multiply(new THREE.Matrix4().makeScale(s[0], s[1], s[2])).multiply(new THREE.Matrix4().makeTranslation(-c(hR, 0), -c(hR, 1), -c(hR, 2))); }
  /* the feet: box to box, in line with the foot (a modelled shoe or a big anime foot is not the shape its toe joint says) */
  for (const S of ['Left', 'Right']) { const f = S + 'Foot', t = S + 'ToeBase'; if (!J[f] || !T[f] || !J[t] || !T[t]) continue; const ang = X => { const d = X[t].clone().sub(X[f]); return {yaw: Math.atan2(d.x, d.z), pitch: Math.atan2(d.y, Math.hypot(d.x, d.z))}; }, a = ang(J), b = ang(T); if (Math.abs(a.pitch - b.pitch) > .6) continue;
    const bx = (P, top, X, y) => { const l = [[], [], []], c = Math.cos(y), s = Math.sin(y), re = new RegExp('^' + S + '(Foot|Toe)'); let lo = 1e9; for (let i = 0; i < P.length / 3; i++) { if (!re.test(top(i) || '')) continue; const x = P[i * 3] - X[f].x, z = P[i * 3 + 2] - X[f].z; lo = Math.min(lo, P[i * 3 + 1]); if (P[i * 3 + 1] > X[f].y) continue; l[0].push(x * c - z * s); l[2].push(x * s + z * c); } if (l[0].length < 12) return null; const q = k => { l[k].sort((x, y) => x - y); return [l[k][Math.floor(l[k].length * .01)], l[k][Math.ceil(l[k].length * .99) - 1]]; }; return {x: q(0), y: [lo, X[f].y], z: q(2)}; };
    const r = bx(R.P, topR, J, a.yaw), g = bx(B.P, topB, T, b.yaw); if (!r || !g) continue; const k = e => Math.max(.4, Math.min(2.5, (g[e][1] - g[e][0]) / Math.max(1e-3, r[e][1] - r[e][0]))), m = (h, e) => (h[e][0] + h[e][1]) / 2;
    M[f] = M[t] = new THREE.Matrix4().makeTranslation(T[f].x, g.y[0], T[f].z).multiply(new THREE.Matrix4().makeRotationY(b.yaw)).multiply(new THREE.Matrix4().makeTranslation(m(g, 'x'), 0, m(g, 'z'))).multiply(new THREE.Matrix4().makeScale(k('x'), k('y'), k('z'))).multiply(new THREE.Matrix4().makeTranslation(-m(r, 'x'), 0, -m(r, 'z'))).multiply(new THREE.Matrix4().makeRotationY(-a.yaw)).multiply(new THREE.Matrix4().makeTranslation(-J[f].x, -r.y[0], -J[f].z)); }
  Object.keys(J).forEach(c => { if (M[c]) return; let p = up[c]; while (p && !M[p]) p = up[p]; M[c] = M[p] || M.Hips || new THREE.Matrix4(); }); return M; }
/* blend the bone moves by a mesh's weights and move its points: out positions */
/* weights softened over the mesh (at most `top` bones a point, the strongest): a body carried with them bends without creases
   where two bones' moves differ */
function gfSoft(n, nb, si, sw, id, A, rounds) { const F = new Float32Array(n * nb), SI = new Uint16Array(n * 8), SW = new Float32Array(n * 8); for (let i = 0; i < n; i++) { if (id[i] !== i) continue; for (let k = 0; k < 4; k++) F[i * nb + si[i * 4 + k]] += sw[i * 4 + k]; } gfSmooth(F, nb, id, A, rounds);
  const l = []; for (let i = 0; i < n; i++) { l.length = 0; for (let b = 0; b < nb; b++) { const w = F[i * nb + b]; if (w > 1e-3) l.push([b, w]); } l.sort((a, b) => b[1] - a[1]); for (let k = 0; k < 8 && k < l.length; k++) { SI[i * 8 + k] = l[k][0]; SW[i * 8 + k] = l[k][1]; } } return {si: SI, sw: SW, K: 8}; }
function gfSkin(P, names, si, sw, M, K) { K = K || 4; const n = P.length / 3, out = new Float32Array(n * 3), E = names.map(c => (M[c] || M.Hips).elements);
  for (let i = 0; i < n; i++) { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; let a = 0, b = 0, c = 0, t = 0;
    for (let k = 0; k < K; k++) { const w = sw[i * K + k]; if (!w) continue; const e = E[si[i * K + k]]; a += w * (e[0] * x + e[4] * y + e[8] * z + e[12]); b += w * (e[1] * x + e[5] * y + e[9] * z + e[13]); c += w * (e[2] * x + e[6] * y + e[10] * z + e[14]); t += w; }
    if (!t) { a = x; b = y; c = z; t = 1; } out[i * 3] = a / t; out[i * 3 + 1] = b / t; out[i * 3 + 2] = c / t; }
  return out; }
/* {M, P1 (reference carried by the joints), D (then moved onto the skin), W (the character's weights there, 4 pairs)} */
const GF_WRAPS = {};   // kept for the page: the same body as modelled (its points + bones) wears the next outfit at once
function gfBodyKey(ch, B) { if (B.key) return B.key; let h = 7; for (let i = 0; i < B.P.length; i += 7) h = (h * 31 + Math.round(B.P[i] * 1e4)) | 0; for (let i = 0; i < B.W.length; i += 13) h = (h * 31 + Math.round(B.W[i] * 1e3)) | 0; return B.key = [ch.base.id, B.n, h].join('|'); }
function gfWrap(ch, R) { const B = gfBody(ch); if (B.wraps[R.path]) return B.wraps[R.path]; const ck = gfBodyKey(ch, B) + '|' + R.path; if (GF_WRAPS[ck]) return B.wraps[R.path] = GF_WRAPS[ck];
  const n = R.n, M = gfCarry(R, B), sf = R.soft || (R.soft = gfSoft(R.n, R.names.length, R.si, R.sw, R.id, R.A, 16)), P1 = gfSkin(R.P, R.names, sf.si, sf.sw, M, 8), P = P1.slice(), D = new Float32Array(n * 3), C = new Float32Array(n), {id, A, I} = R, S = B.surf;
  const N = new Float32Array(n * 3), rounds = [[.14, 60], [.12, 40], [.1, 26], [.08, 16], [.06, 10], [.05, 6], [.04, 4], [.03, 2]];
  // fingers and toes are too fine for a nearest-skin fit: they stay where the joints put them
  const fine = R.names.map(c => /Hand(Thumb|Index|Middle|Ring|Pinky)|Eye/.test(c)), hold = new Float32Array(n); for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) if (fine[R.si[i * 4 + k]]) hold[i] += R.sw[i * 4 + k];
  rounds.forEach(([reach, sm]) => { gfNormals(P, I, id, N); D.fill(0); C.fill(0);
    for (let i = 0; i < n; i++) { if (id[i] !== i || sm > 20 && i % 3) continue; const h = S.near(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], reach, N[i * 3], N[i * 3 + 1], N[i * 3 + 2], .35, R.reg[i]); if (!h) continue;
      const c = (1 - gfS(reach * .6, reach, h.d)) * (1 - .97 * Math.min(1, hold[i])); C[i] = c; D[i * 3] = (h.x - P[i * 3]) * c; D[i * 3 + 1] = (h.y - P[i * 3 + 1]) * c; D[i * 3 + 2] = (h.z - P[i * 3 + 2]) * c; }
    gfSmooth(D, 3, id, A, sm); gfSmooth(C, 1, id, A, sm);
    for (let i = 0; i < n; i++) { const c = Math.max(C[i], .05); for (let k = 0; k < 3; k++) P[i * 3 + k] += D[i * 3 + k] / c * Math.min(1, C[i] * 1.5); } });
  for (let i = 0; i < n * 3; i++) D[i] = P[i] - P1[i];
  const W = new Float32Array(n * 8); gfNormals(P, I, id, N); for (let i = 0; i < n; i++) { const h = S.near(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], .15, N[i * 3], N[i * 3 + 1], N[i * 3 + 2], .2, R.reg[i]) || S.near(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], .3); if (h) gfMix(B.W, [B.I[h.t * 3], B.I[h.t * 3 + 1], B.I[h.t * 3 + 2]], [h.u, h.v, h.w], W, i); }
  return B.wraps[R.path] = GF_WRAPS[ck] = {M, P1, P2: P, N2: N, D, W, surf: R.surf || (R.surf = new GfSurf(R.P, R.N, R.I), R.surf.g = gfTriRegions(R.I, R.reg), R.surf)}; }
/* mixes the weights (4 pairs a point) of several points into out[i] */
function gfMix(W, pts, ws, out, i) { const m = new Map(); pts.forEach((p, e) => { for (let k = 0; k < 4; k++) { const w = W[(p * 4 + k) * 2 + 1] * ws[e]; if (w > 0) { const b = W[(p * 4 + k) * 2]; m.set(b, (m.get(b) || 0) + w); } } }); gfTop(m, out, i); }
function gfTop(m, out, i) { const l = [...m].sort((a, b) => b[1] - a[1]).slice(0, 4); let t = 0; l.forEach(x => { t += x[1]; }); for (let k = 0; k < 4; k++) { out[(i * 4 + k) * 2] = l[k] ? l[k][0] : 0; out[(i * 4 + k) * 2 + 1] = l[k] ? l[k][1] / t : 0; } if (!l.length) out[i * 8 + 1] = 1; }

/* ------------------------------------------------------------------ 2. a garment onto the character ---------------- */
/* o = one skinned mesh of the part file, info = its wardrobe entry {slot, rigid, cloth, layer}. Returns a stand-in mesh for
   c3dWrap (points in the host body's mesh space, the character's bones) + G, everything gfPlace needs later */
/* every waistband ends at the natural waist, and the hem of a top that would stop right at it is let down over it: the pieces
   come from many authors, cut low or short, and left a bare strip between them (never a crop top: that is meant to end
   higher). The edge slides along the reference body, at the distance from the skin it had. (heights: m above the hip joint) */
const GF_WAIST = {band: .15, hem: .04, crop: .2};
function gfWaist(R, S, P, I, id, A, slot, ro) { const J = R.J, up = slot !== 'torso'; if (!J.LeftUpLeg) return; const y0 = J.LeftUpLeg.y, K = 16, at = (i) => (Math.atan2(P[i * 3], P[i * 3 + 2]) / (2 * Math.PI) + 1) * K, e = new Float32Array(K).fill(NaN);
  for (const i of gfBorder(I, id)) { const y = P[i * 3 + 1] - y0; if (Math.abs(y) > .22 || Math.abs(P[i * 3]) > .3 || ro[i] & 12) continue; const k = Math.floor(at(i)) % K; if (up ? !(e[k] >= y) : !(e[k] <= y)) e[k] = y; }
  const has = [...e].filter(x => x === x); if (has.length < K / 2) return; const mid = has.slice().sort((a, b) => a - b)[has.length >> 1]; if (up ? mid < 0 || mid >= GF_WAIST.band - .005 : mid <= GF_WAIST.hem + .015 || mid >= GF_WAIST.crop) return;
  for (let k = 0; k < K; k++) if (!(Math.abs(e[k] - mid) < .05)) e[k] = mid; const E = e.map((x, k) => (e[(k + K - 1) % K] + 2 * x + e[(k + 1) % K]) / 4), n = id.length, D = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { if (id[i] !== i || ro[i] & 12) continue; const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], q = at(i) - .5, k = Math.floor(q), u = q - k, ed = y0 + E[(k + K) % K] * (1 - u) + E[(k + 1 + K) % K] * u, s = up ? (y0 + GF_WAIST.band - ed) * gfS(y0 - .05, ed, y) : (y0 + GF_WAIST.hem - ed) * gfS(ed + Math.max(.16, (ed - y0 - GF_WAIST.hem) * 2.1), ed, y); if (Math.abs(s) < 1e-4) continue;
    let h = S.near(x, y, z, .2, 0, 0, 0, -2, ro[i]); if (!h) continue; const d = (x - h.x) * h.nx + (y - h.y) * h.ny + (z - h.z) * h.nz; h = S.near(x, y + s, z, .2, 0, 0, 0, -2, ro[i]); if (!h) continue;
    D[i * 3] = h.x + h.nx * d - x; D[i * 3 + 1] = s; D[i * 3 + 2] = h.z + h.nz * d - z; }
  gfSmooth(D, 3, id, A, 3); for (let i = 0; i < n * 3; i++) P[i] += D[i]; }
function gfGarment(ch, R, o, host, info) { const B = gfBody(ch), X = gfWrap(ch, R), g0 = o.geometry, n = g0.attributes.position.count, v = new THREE.Vector3();
  const G0 = new Float32Array(n * 3); for (let i = 0; i < n; i++) v.fromBufferAttribute(g0.attributes.position, i).applyMatrix4(o.bindMatrix).toArray(G0, i * 3);
  const I = g0.index ? Uint32Array.from(g0.index.array) : Uint32Array.from({length: n}, (_, i) => i), id = gfWeld(G0), A = gfAdj(n, I, id), N0 = gfNormals(G0, I, id);
  const names = o.skeleton.bones.map(b => rtCanon(b.name)), si = c3dPlain(g0.attributes.skinIndex).array, sw = c3dPlain(g0.attributes.skinWeight, true).array, slot = info.slot, onHead = /^(hair|beard|face|head|eyebrows)$/.test(slot);
  const ro = onHead ? new Uint8Array(n).fill(2) : gfPtRegions(n, names.map(gfRegion), (i, k) => si[i * 4 + k], (i, k) => sw[i * 4 + k]);   // a robe's side is near the hand but belongs to the leg
  if (/^(legs|skirt|torso)$/.test(slot) && !info.old && !info.rigid) { gfWaist(R, X.surf, G0, I, id, A, slot, ro); gfNormals(G0, I, id, N0); }
  const sf = onHead ? null : gfSoft(n, names.length, si, sw, id, A, 8), P = onHead ? gfSkin(G0, names.map(() => 'Head'), si, sw, X.M) : gfSkin(G0, names, sf.si, sf.sw, X.M, 8), dist = new Float32Array(n), ft = new Float32Array(n * 3), fn = new Float32Array(n * 3), W = new Float32Array(n * 8), D = new Float32Array(n * 3);
  // the skin it lies on (reference body): distance, and the move that skin made
  const pts = X.pts || (X.pts = gfPts(R.P, .02)), body = onHead ? X.headPts || (X.headPts = (() => { const u = new Uint8Array(R.n); for (let i = 0; i < R.n; i++) for (let k = 0; k < 4; k++) if (R.names[R.si[i * 4 + k]] === 'Head' && R.sw[i * 4 + k] > .3) u[i] = 1; return gfPts(R.P, .02, u); })()) : pts;
  for (let i = 0; i < n; i++) { if (id[i] !== i) continue; const x = G0[i * 3], y = G0[i * 3 + 1], z = G0[i * 3 + 2], h = X.surf.near(x, y, z, .6, N0[i * 3], N0[i * 3 + 1], N0[i * 3 + 2], .1, ro[i]) || X.surf.near(x, y, z, .8, 0, 0, 0, -2, ro[i]);
    const d = dist[i] = h ? h.d : .5; if (h) { ft[i * 3] = h.x; ft[i * 3 + 1] = h.y; ft[i * 3 + 2] = h.z; fn[i * 3] = h.nx; fn[i * 3 + 1] = h.ny; fn[i * 3 + 2] = h.nz; } let s = 0, a = 0, b = 0, c = 0; const r = Math.min(.12, .022 + d * .9), sum = (j, e) => { if (!(R.reg[j] & ro[i])) return; const q = 1 - e / (r * r * 1.0001), w = q * q * Math.max(.02, R.N[j * 3] * N0[i * 3] + R.N[j * 3 + 1] * N0[i * 3 + 1] + R.N[j * 3 + 2] * N0[i * 3 + 2] + .3); s += w; a += X.D[j * 3] * w; b += X.D[j * 3 + 1] * w; c += X.D[j * 3 + 2] * w; };
    if (h) { const ox = h.x, oy = h.y, oz = h.z, f = [R.I[h.t * 3], R.I[h.t * 3 + 1], R.I[h.t * 3 + 2]], uv = [h.u, h.v, h.w]; body(ox, oy, oz, r, sum); if (!s) f.forEach((j, k) => { s += uv[k]; a += X.D[j * 3] * uv[k]; b += X.D[j * 3 + 1] * uv[k]; c += X.D[j * 3 + 2] * uv[k]; });
      gfMix(X.W, f, uv, W, i); }
    if (s) { D[i * 3] = a / s; D[i * 3 + 1] = b / s; D[i * 3 + 2] = c / s; } }
  // loose cloth takes a calm, wide average of the moves; so do its weights
  const loose = new Float32Array(n); for (let i = 0; i < n; i++) loose[i] = .15 + .8 * gfS(.008, .05, dist[id[i]]);
  gfSmooth(D, 3, id, A, 14, loose);
  /* a shoe keeps its shape: the foot part takes only the foot's box move (gfCarry), not its toes and arch */
  let fk = null; if (slot === 'feet' && R.J.LeftFoot) { fk = new Float32Array(n); const y = R.J.LeftFoot.y; for (let i = 0; i < n; i++) { fk[i] = 1 - gfS(y - .005, y + .05, G0[i * 3 + 1]); for (let k = 0; k < 3; k++) D[i * 3 + k] *= 1 - fk[i]; } }
  /* fingers and toes are too close together to be pushed off the skin (one would be pushed by the next): there a glove / sock
     only follows, and the skin under it is drawn deeper */
  if (/^(hands|socks)$/.test(slot)) { fk = new Float32Array(n); const f = names.map(c => /Hand(Thumb|Index|Middle|Ring|Pinky)|Toe/.test(c) ? 1 : 0); for (let i = 0; i < n; i++) { let a = 0; for (let k = 0; k < 4; k++) a += f[si[i * 4 + k]] * sw[i * 4 + k]; fk[i] = Math.min(1, a * 3); } gfSmooth(fk, 1, id, A, 3); }
  if (info.rigid) { gfRigid(P, D); } else for (let i = 0; i < n * 3; i++) P[i] += D[i];
  if (slot === 'face') gfAtEyes(ch, R, G0, P, I, id);
  if (/^(torso|outer)$/.test(slot) && !info.rigid) gfNeckline(ch, R, G0, P, I, id);
  // the weights: the skin under it near the body, the garment's own (made with it) mixed in where it hangs free
  const wy = /^(torso|outer)$/.test(slot) && info.cloth >= .5 && R.J.LeftUpLeg && ch.bones.Hips ? gfWaistSeam(G0, I, id, ro, R.J.LeftUpLeg.y) : null;
  const own = names.map(c => { let x = c; while (x && !ch.bones[x]) x = R.up[x]; return B.idx(ch.bones[x] || ch.bones.Hips); }), hd = ch.bones.Head ? B.idx(ch.bones.Head) : 0, nb = B.bones.length, m = new Map();
  if (onHead) { W.fill(0); for (let i = 0; i < n; i++) { W[i * 8] = hd; W[i * 8 + 1] = 1; } }
  else { const F = new Float32Array(n * nb), am = new Float32Array(n);
    for (let i = 0; i < n; i++) { if (id[i] !== i) continue; const f = gfS(.02, .09, dist[i]) * .7; am[i] = Math.min(.9, .12 + 1.1 * gfS(.01, .07, dist[i]));
      for (let k = 0; k < 4; k++) { F[i * nb + W[(i * 4 + k) * 2]] += W[(i * 4 + k) * 2 + 1] * (1 - f); F[i * nb + own[si[i * 4 + k]]] += sw[i * 4 + k] * f; } }
    if (info.cloth) for (let i = 0; i < n; i++) if (ro[i] & 12) am[i] = Math.min(am[i], .22);   // a sleeve keeps its elbow: blurred, it cuts the corner of a bent arm
    gfSmooth(F, nb, id, A, info.cloth ? 24 : 8, am);
    // a sleeve sewn in as its own sheet: its edge moves with the armhole it starts under, or a raised arm pulls it out of there
    if (/^(torso|outer)$/.test(slot)) gfSew(F, nb, G0, I, id, A, ro);
    // trousers between the legs: a wide blend, so a thigh lifted high opens the fold instead of pinching it
    if (slot === 'legs' && R.J.LeftUpLeg) { const c = R.J.LeftUpLeg, w = Math.abs(c.x) * 1.5; for (let i = 0; i < n; i++) am[i] = .9 * gfS(w, w * .4, Math.hypot(G0[i * 3], G0[i * 3 + 1] - c.y + .04)); gfSmooth(F, nb, id, A, 14, am); }
    // a waistband and the hem of a top over it sit on the hips and move as one: led by the thigh or the spine, a long stride
    // pulls them apart. The thigh takes over below the hip joint, the spine above the waist
    if (R.J.LeftUpLeg && ch.bones.Hips && !(info.cloth >= .5) && /^(legs|skirt|torso|outer)$/.test(slot)) { const y0 = R.J.LeftUpLeg.y, hb = B.idx(ch.bones.Hips);
      for (let i = 0; i < n; i++) { if (id[i] !== i || ro[i] & 12) continue; const y = G0[i * 3 + 1], h = gfS(y0, y0 + .09, y) * (1 - gfS(y0 + .02, y0 + .08, y)); if (!h) continue; let t = 0; for (let b = 0; b < nb; b++) { const w = F[i * nb + b]; t += w; F[i * nb + b] = w * (1 - h); } F[i * nb + hb] += t * h; } }
    // a dress whose skirt is a sheet of its own, sewn on at the waist: both sides of that seam sit on the hips
    if (wy != null) { const hb = B.idx(ch.bones.Hips); for (let i = 0; i < n; i++) { if (id[i] !== i || ro[i] & 12) continue; const y = G0[i * 3 + 1], h = gfS(wy - .1, wy - .03, y) * (1 - gfS(wy + .02, wy + .12, y)); if (!h) continue; let t = 0; for (let b = 0; b < nb; b++) { const w = F[i * nb + b]; t += w; F[i * nb + b] = w * (1 - h); } F[i * nb + hb] += t * h; } }
    // a skirt / robe below the crotch is one tube round both legs: it swings with the thighs (a calm blend across, more and more
    // the hips' own further down and where it stands wide off the leg, or a full skirt would fly up with the knee), never with a knee, a foot or a hand near it. The cloth does the rest
    const J = R.J; if ((info.cloth >= .5 || slot === 'skirt') && slot !== 'legs' && J.LeftUpLeg && J.LeftLeg && ch.bones.LeftUpLeg && ch.bones.RightUpLeg && ch.bones.Hips) { const y0 = J.LeftUpLeg.y - .04, len = J.LeftUpLeg.y - J.LeftLeg.y, xw = Math.max(.08, Math.abs(J.LeftLeg.x)), bi = [ch.bones.Hips, ch.bones.LeftUpLeg, ch.bones.RightUpLeg].map(b => B.idx(b)), sg = J.LeftLeg.x < 0 ? -1 : 1;
      for (let i = 0; i < n; i++) { if (id[i] !== i || ro[i] & 12) continue; const y = y0 - G0[i * 3 + 1], h = gfS(0, len * .5, y); if (!h) continue; const L = gfS(-xw, xw, G0[i * 3] * sg), p = Math.max(.2 * gfS(len, len * 2, y), .6 * gfS(.16, .4, dist[i])); for (let b = 0; b < nb; b++) F[i * nb + b] *= 1 - h; F[i * nb + bi[0]] += h * p; F[i * nb + bi[1]] += h * (1 - p) * L; F[i * nb + bi[2]] += h * (1 - p) * (1 - L); }
      gfSmooth(F, nb, id, A, 3, am); }
    for (let i = 0; i < n; i++) { m.clear(); for (let b = 0; b < nb; b++) if (F[i * nb + b] > .004) m.set(b, F[i * nb + b]); gfTop(m, W, i); } }
  const inside = new Uint8Array(n); for (let i = 0; i < n; i++) { const j = id[i] * 3; if ((G0[j] - ft[j]) * fn[j] + (G0[j + 1] - ft[j + 1]) * fn[j + 1] + (G0[j + 2] - ft[j + 2]) * fn[j + 2] < (info.old && slot !== 'feet' ? -.04 : -.006)) inside[i] = 1; }   // modelled inside the body on purpose (a closed seam, a lining)
  const seam = /^(torso|outer)$/.test(slot) && !info.rigid ? gfSeams(G0, I, id, A) : null, ov = info.rigid || onHead || /^(feet|hands|socks)$/.test(slot) ? null : gfOver(G0, ft, fn, dist, id, A);
  // stand-in mesh for c3dWrap
  const HBi = host.bindMatrix.clone().invert(), g = new THREE.BufferGeometry(), pa = new Float32Array(n * 3), SI = new Uint16Array(n * 4), SW = new Float32Array(n * 4), use = [], map = new Map();
  for (let i = 0; i < n * 4; i++) { const w = W[i * 2 + 1]; if (!w) continue; let k = map.get(W[i * 2]); if (k === undefined) { k = use.length; use.push(B.bones[W[i * 2]]); map.set(W[i * 2], k); } SI[i] = k; SW[i] = w; }
  for (let i = 0; i < n; i++) v.fromArray(P, i * 3).applyMatrix4(HBi).toArray(pa, i * 3); const NN = gfNormals(P, I, id);
  g.setAttribute('position', new THREE.BufferAttribute(pa, 3)); g.setAttribute('normal', new THREE.BufferAttribute(NN.slice(), 3)); g.setAttribute('skinIndex', new THREE.BufferAttribute(SI, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(SW, 4));
  ['uv', 'color'].forEach(k => { if (g0.attributes[k]) g.setAttribute(k, g0.attributes[k].clone()); }); g.setIndex(new THREE.BufferAttribute(I, 1));
  const mesh = {name: o.name, geometry: g, material: o.material, bindMatrix: host.bindMatrix.clone(), skeleton: {bones: use, boneInverses: use.map(b => (ch.W0.get(b) || new THREE.Matrix4()).clone().invert())}};
  const reg = gfPtRegions(n, B.bones.map(b => gfRegion(rtCanon(rtRole(b).name))), (i, k) => W[(i * 4 + k) * 2], (i, k) => W[(i * 4 + k) * 2 + 1]);
  return {mesh, G: {P, G0, wy, seam, ov, inside, fk, W1: null, reg, triReg: gfTriRegions(I, reg), I, id, A, dist, info, n, R, near: null}}; }
/* where this character's eyes are: the middle of its irises (or whole eyes) + every point of the face round them that glasses
   must stay in front of. null = no eyes modelled (a mannequin) */
function gfEyes(ch) { if (ch.gfE !== undefined) return ch.gfE; const of = re => ch.meshes.filter(m => m.kind === 'base' && re.test(m.mesh.material.name || '') && !/extra|brow|lash|line/i.test(m.mesh.material.name || '')).map(m => c3dNeutral(ch, m.mesh, null)), front = [];
  let L = of(/iris|pupil/i); if (!L.length) L = of(/eye|sclera/i); if (!L.length) return ch.gfE = null; const lo = [1e9, 1e9], hi = [-1e9, -1e9]; L.forEach(P => { for (let i = 0; i < P.length; i += 3) { const x = Math.abs(P[i]); lo[0] = Math.min(lo[0], x); hi[0] = Math.max(hi[0], x); lo[1] = Math.min(lo[1], P[i + 1]); hi[1] = Math.max(hi[1], P[i + 1]); } });
  const E = {x: (lo[0] + hi[0]) / 2, y: (lo[1] + hi[1]) / 2, front}; if (hi[1] - lo[1] > .09 || E.x < .01) return ch.gfE = null;
  ch.meshes.forEach(m => { if (m.kind !== 'base' || gfOwnSlot(m)) return; const P = c3dNeutral(ch, m.mesh, null); for (let i = 0; i < P.length; i += 3) if (Math.abs(Math.abs(P[i]) - E.x) < .035 && Math.abs(P[i + 1] - E.y) < .03) front.push(P[i], P[i + 1], P[i + 2]); }); return ch.gfE = E; }
/* glasses, a visor, a mask: laid out by the head's box they sit on the brow of an anime face, whose eyes are low and wide. So
   they go by the eyes: up / down and a little wider or narrower as one piece, then forward until nothing of the face or its lashes is in front of a lens */
function gfAtEyes(ch, R, G0, P, I, id) { const E = gfEyes(ch), J = R.J.LeftEye, n = id.length; if (!E || !J) return; const fit = (k, v) => { let a = 0, b = 0, u = 0, q = 0; for (let i = 0; i < n; i++) { a += G0[i * 3 + k]; b += P[i * 3 + k]; } a /= n; b /= n; for (let i = 0; i < n; i++) { const x = G0[i * 3 + k] - a; u += x * x; q += x * (P[i * 3 + k] - b); } return b + (v - a) * (u > 1e-9 ? q / u : 1); };
  const x0 = fit(0, 0), xe = Math.abs(fit(0, Math.abs(J.x)) - x0), dy = Math.max(-.07, Math.min(.05, E.y - fit(1, J.y))), sx = Math.max(.92, Math.min(1.15, E.x / Math.max(.01, xe))); for (let i = 0; i < n; i++) { P[i * 3] = x0 + (P[i * 3] - x0) * sx; P[i * 3 + 1] += dy; }
  const C = .004, K = new Map(), key = (x, y) => Math.round(x / C) * 4096 + Math.round(y / C); for (let i = 0; i < E.front.length; i += 3) { const k = key(E.front[i], E.front[i + 1]), z = E.front[i + 2]; if (!(K.get(k) >= z)) K.set(k, z); }
  let dz = 0; for (let t = 0; t < I.length; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, m = Math.min(12, Math.ceil(Math.max(Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1]), Math.hypot(P[a] - P[c], P[a + 1] - P[c + 1]), Math.hypot(P[c] - P[b], P[c + 1] - P[b + 1])) / C) + 1);
    for (let i = 0; i <= m; i++) for (let j = 0; j <= m - i; j++) { const u = i / m, v = j / m, w = 1 - u - v, x = P[a] * u + P[b] * v + P[c] * w; if (Math.abs(Math.abs(x) - E.x) > .024) continue; const z = K.get(key(x, P[a + 1] * u + P[b + 1] * v + P[c + 1] * w)); if (z === undefined) continue; dz = Math.max(dz, z + .003 - (P[a + 2] * u + P[b + 2] * v + P[c + 2] * w)); } }
  dz = Math.min(dz, .025); for (let i = 0; i < n; i++) P[i * 3 + 2] += dz; }
/* the room inside a shoe, per foot: along it, centimetre by centimetre, how wide, how high its sole and its upper are. A foot
   wider or longer than the shoe (spread toes) is DRAWN drawn in to fit (c3dX, like the hair under a hat): its mesh stays as it is.
   gives f(x, y, z, side bit) -> [dx, dy, dz, 1 = in the closed front of the shoe] or null */
function gfShoeRoom(ch, d) { const G = d.m.mesh.userData.c3d.gar, P = d.P, F = {}; for (const [bit, S] of [[16, 'Left'], [32, 'Right']]) { const f = ch.bones[S + 'Foot'], t = ch.bones[S + 'ToeBase']; if (!f || !t || !ch.gfW.get(f) || !ch.gfW.get(t)) continue; const a = new THREE.Vector3().setFromMatrixPosition(ch.gfW.get(f)), b = new THREE.Vector3().setFromMatrixPosition(ch.gfW.get(t)), l = Math.hypot(b.x - a.x, b.z - a.z); if (l < .02) continue;
    const c = (b.z - a.z) / l, s = (b.x - a.x) / l, top = a.y + .02, B = new Map(); let u0 = 1e9, u1 = -1e9; const add = (x, y, z) => { if (y > top) return; const u = (x - a.x) * s + (z - a.z) * c, v = (x - a.x) * c - (z - a.z) * s, k = Math.floor(u * 100); u0 = Math.min(u0, u); u1 = Math.max(u1, u); let q = B.get(k); if (!q) B.set(k, q = [1e9, -1e9, 1e9, -1e9]); q[0] = Math.min(q[0], v); q[1] = Math.max(q[1], v); q[2] = Math.min(q[2], y); q[3] = Math.max(q[3], y); };
    for (let i = 0; i < G.I.length; i += 3) { if (!(G.triReg[i / 3] & bit)) continue; const q = [G.I[i] * 3, G.I[i + 1] * 3, G.I[i + 2] * 3]; for (let e = 0; e <= 4; e++) for (let g = 0; g <= 4 - e; g++) { const w = [e / 4, g / 4, 1 - (e + g) / 4]; add(...[0, 1, 2].map(k => P[q[0] + k] * w[0] + P[q[1] + k] * w[1] + P[q[2] + k] * w[2])); } }
    if (u1 - u0 < .08) continue; const k0 = Math.floor(u0 * 100), k1 = Math.floor(u1 * 100), T = []; for (let k = k0; k <= k1; k++) T.push(B.get(k) || T[T.length - 1]); F[bit] = {a, c, s, top, u0, u1, k0, T}; }
  return (x, y, z, bit) => { const q = F[bit]; if (!q || y > q.top) return null; const u = (x - q.a.x) * q.s + (z - q.a.z) * q.c, v = (x - q.a.x) * q.c - (z - q.a.z) * q.s, U = Math.max(q.u0 + .012, Math.min(q.u1 - .014, u)), e = Math.max(0, Math.min(q.T.length - 1.001, U * 100 - .5 - q.k0)), i = Math.floor(e), g = e - i, A = q.T[i], C = q.T[i + 1] || A, m = k => A[k] + (C[k] - A[k]) * g;
    const front = gfS(.52, .64, (U - q.u0) / (q.u1 - q.u0)), v0 = m(0) + .006, v1 = m(1) - .006, y0 = Math.max(A[2], C[2], ...[-4, -2, 2, 4].map(k => (q.T[i + k] || A)[2])) + .012, y1 = m(3) - .006, cv = (v0 + v1) / 2, hv = Math.max(.004, (v1 - v0) / 2), cy = (y0 + y1) / 2, hy = Math.max(.003, (y1 - y0) / 2);
    let V = Math.max(v0, Math.min(v1, v)), Y = Math.max(y0, y); if (front > 0) { let p = (V - cv) / hv, o = (Math.min(y1, Y) - cy) / hy; if (o > 0) { const h = Math.cbrt(Math.abs(p) ** 3 + o ** 3); if (h > 1) { p /= h; o /= h; } } V += (cv + p * hv - V) * front; Y += (cy + o * hy - Y) * front; }
    const du = U - u, dv = V - v; return [du * q.s + dv * q.c, Y - y, du * q.c - dv * q.s, front > .5 || Y > y + .001 ? 1 : 0]; }; }   // (last: inside the shoe whatever the rays say: its front, and what would come out under its sole)
/* a hem band or a cuff modelled as a sheet of its own: which of its edge points sit on an edge of another sheet. Fitting moves
   the two apart by a little; they are brought together again, the move spread over the threads next to them */
function gfSeams(G0, I, id, A) { const n = id.length, C = new Int32Array(n).fill(-1), L = []; for (let i = 0; i < n; i++) { if (id[i] !== i || C[i] >= 0) continue; const q = [i]; C[i] = i; for (let k = 0; k < q.length; k++) for (let e = A.st[q[k]]; e < A.st[q[k] + 1]; e++) { const b = id[A.L[e]]; if (C[b] < 0) { C[b] = i; q.push(b); } } }
  const E = [...gfBorder(I, id)], use = new Uint8Array(n); E.forEach(i => { use[i] = 1; }); const near = gfPts(G0, .01, use); E.forEach(i => { let b = -1, bd = 1; near(G0[i * 3], G0[i * 3 + 1], G0[i * 3 + 2], .008, (j, d) => { if (C[j] !== C[i] && d < bd) { bd = d; b = j; } }); if (b >= 0) L.push(i, b); }); return L.length ? Uint32Array.from(L) : null; }
/* the height of the waist seam of a dress made of a bodice and a separate skirt (null = it is one piece): the top of a sheet
   that goes all the way round and reaches down over the legs, with the hem of a higher sheet at it */
function gfWaistSeam(G0, I, id, ro, y0) { const n = id.length, sh = new Int32Array(n).map((_, i) => i), root = i => { while (sh[i] !== i) i = sh[i] = sh[sh[i]]; return i; }, S = new Map(); for (let t = 0; t < I.length; t += 3) { sh[root(id[I[t]])] = root(id[I[t + 1]]); sh[root(id[I[t]])] = root(id[I[t + 2]]); }
  for (let i = 0; i < n; i++) { if (ro[i] & 12) continue; const k = root(id[i]), q = S.get(k) || {lo: 1e9, hi: -1e9, x0: 1e9, x1: -1e9}; S.set(k, q); const y = G0[i * 3 + 1], x = G0[i * 3]; q.lo = Math.min(q.lo, y); q.hi = Math.max(q.hi, y); q.x0 = Math.min(q.x0, x); q.x1 = Math.max(q.x1, x); }
  const L = [...S.values()].filter(q => q.x1 - q.x0 > .18); let best = null; for (const a of L) { if (!(a.hi > y0 - .03 && a.hi < y0 + .3 && a.lo < y0 - .12)) continue; if (L.some(b => b !== a && b.hi > a.hi + .15 && Math.abs(b.lo - a.hi) < .05) && (best == null || a.hi > best)) best = a.hi; } return best; }
function gfMend(P, G) { const {G0, seam: L, n, id, A} = G, H = G.half || (G.half = new Float32Array(n).fill(.5)); for (let r = 0; r < 4; r++) { const D = new Float32Array(n * 3), c = new Uint8Array(n), F = new Float32Array(n * 3); for (let e = 0; e < L.length; e += 2) { const i = L[e], j = L[e + 1]; c[i]++; c[j]++; for (let k = 0; k < 3; k++) { const d = (P[i * 3 + k] - P[j * 3 + k] - G0[i * 3 + k] + G0[j * 3 + k]) / 2; D[i * 3 + k] -= d; D[j * 3 + k] += d; } }
    for (let i = 0; i < n; i++) if (c[i]) for (let k = 0; k < 3; k++) D[i * 3 + k] /= c[i]; F.set(D); gfSmooth(F, 3, id, A, r > 1 ? 2 : 6, H); for (let i = 0; i < n; i++) { const j = id[i], S = c[j] ? D : F; for (let k = 0; k < 3; k++) P[i * 3 + k] += S[j * 3 + k]; } } }
/* the points on a piece's open edges */
function gfSew(F, nb, P, I, id, A, reg) { const n = id.length, sh = new Int32Array(n).map((_, i) => i), root = i => { while (sh[i] !== i) i = sh[i] = sh[sh[i]]; return i; }; for (let t = 0; t < I.length; t += 3) { sh[root(id[I[t]])] = root(id[I[t + 1]]); sh[root(id[I[t]])] = root(id[I[t + 2]]); }
  const near = gfPts(P, .04), on = new Float32Array(n), S = []; for (const q of gfBorder(I, id)) { const i = id[q]; if (on[i] || !(reg[i] & 12)) continue; let b = -1, bd = 1; near(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], .04, (j, d) => { if (d < bd && id[j] === j && root(j) !== root(i)) { bd = d; b = j; } }); if (b >= 0) { S.push([i, Float32Array.from(F.subarray(b * nb, b * nb + nb))]); on[i] = 1; } }
  if (!S.length) return; S.forEach(([i, w]) => F.set(w, i * nb)); const am = new Float32Array(n), ring = Float32Array.from(on); gfSmooth(ring, 1, id, A, 5); for (let i = 0; i < n; i++) am[i] = on[i] ? 0 : Math.min(.9, ring[i] * 6); gfSmooth(F, nb, id, A, 10, am); }
function gfBorder(I, id) { const E = new Map(), out = new Set(); for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const a = id[I[t + e]], b = id[I[t + (e + 1) % 3]], k = a < b ? a * 1048576 + b : b * 1048576 + a; E.set(k, (E.get(k) || 0) + 1); } E.forEach((c, k) => { if (c === 1) { out.add(Math.floor(k / 1048576)); out.add(k % 1048576); } }); return out; }
/* a neckline keeps its share of the shoulder's width: on a body with steep shoulders it would slide out over the arms */
function gfNeckline(ch, R, G0, P, I, id) { const J = R.J, A = ch.bones.LeftArm, C = ch.bones.RightArm; if (!J.LeftArm || !J.RightArm || !A || !C) return; const p = b => new THREE.Vector3().setFromMatrixPosition(ch.W0.get(b)), a = p(A), c = p(C), mx = (a.x + c.x) / 2, half = Math.abs(a.x - c.x) / 2, h0 = Math.abs(J.LeftArm.x - J.RightArm.x) / 2; if (!(half > .02 && h0 > .02)) return;
  const y0 = J.LeftArm.y - .03, ring = [...gfBorder(I, id)].filter(i => G0[i * 3 + 1] > y0 && Math.abs(G0[i * 3]) < h0 * .92); if (ring.length < 8) return; let w0 = 0, w1 = 0; ring.forEach(i => { w0 = Math.max(w0, Math.abs(G0[i * 3])); w1 = Math.max(w1, Math.abs(P[i * 3] - mx)); });
  const want = w0 / h0 * half * 1.04; if (!(w1 > want)) return; const k = want / w1, near = gfPts(G0, .03, (() => { const u = new Uint8Array(id.length); ring.forEach(i => { u[i] = 1; }); return u; })()), f = new Float32Array(id.length);
  for (let i = 0; i < id.length; i++) { if (id[i] !== i || G0[i * 3 + 1] < y0 - .1) continue; let d2 = 1; near(G0[i * 3], G0[i * 3 + 1], G0[i * 3 + 2], .12, (j, d) => { if (d < d2) d2 = d; }); f[i] = 1 - gfS(0, .12, Math.sqrt(d2)); }
  for (let i = 0; i < id.length; i++) { const q = f[id[i]]; if (q) P[i * 3] = mx + (P[i * 3] - mx) * (1 + (k - 1) * q); } }
/* a piece's own layers (a lapel over its jacket, dungarees over their shirt): which point lies over which, and by how much */
function gfOver(G0, ft, fn, dist, id, A) { const ring = new Int32Array(id.length).fill(-1), beside = i => { let q = [i]; ring[i] = i; for (let k = 0; k < 6; k++) { const w = []; for (const a of q) for (let e = A.st[a]; e < A.st[a + 1]; e++) { const b = id[A.L[e]]; if (ring[b] !== i) { ring[b] = i; w.push(b); } } q = w; } };   // a few threads away in the same sheet = a hem or a wrinkle, not another layer
  const n = id.length, use = new Uint8Array(n), I = [], J = [], R = []; for (let i = 0; i < n; i++) use[i] = id[i] === i && dist[i] < .06 ? 1 : 0; const near = gfPts(ft, .015, use), l = [];
  for (let i = 0; i < n; i++) { if (!use[i]) continue; l.length = 0; const x = fn[i * 3], y = fn[i * 3 + 1], z = fn[i * 3 + 2]; near(ft[i * 3], ft[i * 3 + 1], ft[i * 3 + 2], .015, (j, d) => { if (j === i || x * fn[j * 3] + y * fn[j * 3 + 1] + z * fn[j * 3 + 2] < .8) return; const r = (G0[i * 3] - G0[j * 3]) * x + (G0[i * 3 + 1] - G0[j * 3 + 1]) * y + (G0[i * 3 + 2] - G0[j * 3 + 2]) * z; if (r > .0008) l.push([d, j, r]); });
    if (!l.length) continue; beside(i); l.sort((a, b) => a[0] - b[0]); for (let k = 0, c = 0; c < 4 && k < l.length; k++) { if (ring[l[k][1]] === i) continue; c++; I.push(i); J.push(l[k][1]); R.push(Math.min(.012, l[k][2] * .8)); } }
  return {i: Uint32Array.from(I), j: Uint32Array.from(J), r: Float32Array.from(R)}; }
function gfKeepOver(P, G, N) { const o = G.ov, id = G.id; if (!o || !o.i.length) return; const U = new Float32Array(G.n); for (let pass = 0; pass < 3; pass++) { U.fill(0); let any = 0; for (let e = 0; e < o.i.length; e++) { const i = o.i[e], j = o.j[e], a = i * 3, b = j * 3, s = o.r[e] - ((P[a] - P[b]) * N[a] + (P[a + 1] - P[b + 1]) * N[a + 1] + (P[a + 2] - P[b + 2]) * N[a + 2]); if (s > U[i]) { U[i] = Math.min(s, .02); any = 1; } } if (!any) return; gfSmooth(U, 1, id, G.A, 1, G.half || (G.half = new Float32Array(G.n).fill(.5)));
    for (let i = 0; i < G.n; i++) { const j = id[i], u = U[j]; if (u) for (let k = 0; k < 3; k++) P[i * 3 + k] += N[j * 3 + k] * u; } } }
/* a hard piece (glasses, helmet) keeps its shape: the one move + size per axis that follows the skin's moves best */
function gfRigid(P, D) { const n = P.length / 3; for (let k = 0; k < 3; k++) { let a = 0, b = 0; for (let i = 0; i < n; i++) { a += P[i * 3 + k]; b += P[i * 3 + k] + D[i * 3 + k]; } a /= n; b /= n; let u = 0, q = 0;
    for (let i = 0; i < n; i++) { const x = P[i * 3 + k] - a; u += x * x; q += x * (P[i * 3 + k] + D[i * 3 + k] - b); } const s = u > 1e-9 ? Math.max(.85, Math.min(1.2, q / u)) : 1; for (let i = 0; i < n; i++) P[i * 3 + k] = (P[i * 3 + k] - a) * s + b; } }

/* ------------------------------------------------------------------ 3. placing it after every body change ---------- */
const GF_DEF = {tight: 0, gap: 3, conform: 1, smooth: .3, layer: 0, stretch: [1, 1, 1], weight: 1, damp: .35, reach: 1, wind: 0, tuck: -1};   // tuck: -1 = by itself (trousers go into tall boots), 0 = no, 1 = yes
const GF_RANGE = {tight: [-1, 1], gap: [0, 30], conform: [0, 1], smooth: [0, 1], layer: [0, 10], weight: [0, 3], damp: [0, 1], reach: [0, 2], wind: [0, 1], tuck: [-1, 1]};
const GF_LAYER = {eyebrows: 1, socks: 1, feet: 2, beard: 3, legs: 3, torso: 4, face: 4, bracers: 5, arms: 4, hands: 4, skirt: 5, belt: 6, knees: 6, neck: 6, shoulders: 8, outer: 7, hair: 9, head: 10};
const gfNum = (c, k) => { const v = c && c[k]; return v == null || !isFinite(v) ? GF_DEF[k] : +v; };
function gfLayer(ch, m) { const c = ch.design.parts[m.slot], l = gfNum(c, 'layer'); return l > 0 ? l : m.slot === 'socks' ? GF_LAYER.socks : m.mesh.userData.c3d.gar.info.layer || GF_LAYER[m.slot] || 5; }
/* the character's skin as it stands now (every slider in), model space: same points as gfBody */
function gfNow(ch) { const B = gfBody(ch), P = new Float32Array(B.n * 3), v = new THREE.Vector3(); let moved = false;
  B.parts.forEach(p => { const a = p.m.mesh.geometry.attributes.position, M = p.m.mesh.bindMatrix; for (let i = 0; i < p.n; i++) { v.fromBufferAttribute(a, i).applyMatrix4(M).toArray(P, (p.at + i) * 3); } });
  for (let i = 0; i < P.length && !moved; i++) if (Math.abs(P[i] - B.P[i]) > 2e-5) moved = true;
  if (!moved) return {P: B.P, N: B.N, surf: B.surf, same: true, h: gfHash(P)}; const N = gfNormals(P, B.I, B.id); const surf = new GfSurf(P, N, B.I); surf.g = B.triReg; return {P, N, surf, same: false, h: gfHash(P)}; }
/* quick = a garment's own settings changed, the body did not (sliders and the move handle in Character Studio). Each piece
   is kept until its settings, the body or a layer under it change */
function gfPlaceAll(ch, quick) { const L = ch.meshes.filter(m => m.mesh.userData.c3d.gar); if (!L.length) { ch.gfUnderKey = null; gfUnder(ch, null, []); gfOwnHair(ch, null); return; }
  const B = gfBody(ch); let now = quick && ch.gfNowC; if (!now) { now = gfNow(ch); const F = c3dFitRef(ch); if (F && F.skin.some(x => x.userData.rfBaseMesh)) { const BP = new Float32Array(F.n * 3), v = new THREE.Vector3(); let at = 0;
      F.skin.forEach(o => { const a = o.geometry.attributes.position; for (let i = 0; i < a.count; i++) v.fromBufferAttribute(a, i).applyMatrix4(o.bindMatrix).toArray(BP, (at++) * 3); }); now.SK = c3dBaseFront(ch, F, BP); now.h += gfHash(BP); }
    if (ch.gfNowC && ch.gfNowC.h === now.h) now = ch.gfNowC; else ch.gfNowC = now; }
  const done = []; L.sort((a, b) => gfLayer(ch, a) - gfLayer(ch, b));
  const sigOf = m => { const c = ch.design.parts[m.slot] || {}, o = {}; Object.keys(GF_DEF).concat('pos', 'rot', 'scale').forEach(k => { o[k] = c[k]; }); return now.h + (ch.gfFast ? 'f' : '') + JSON.stringify(o); };
  const place = (m, under) => { const G = m.mesh.userData.c3d.gar, sig = sigOf(m) + '|' + under.map(d => d.m.slot + d.sig).join(), C = G.kept || (G.kept = new Map()), hit = C.get(sig); if (hit) { m.gfSig = hit.sig; G.c = hit.c; return hit.P.slice(); }
    const P = gfPlace(ch, m, B, now, under); if (C.size > 3) C.delete(C.keys().next().value); C.set(sig, {P: P.slice(), c: G.c, sig: m.gfSig = gfHash(P)}); return P; };
  /* which goes inside which: trousers into tall boots, a shirt into trousers when asked. The inner one is laid flat on the
     skin where the outer one covers it, so the outer one is not blown up by it */
  const of = s => L.find(m => m.slot === s), tuck = s => gfNum(ch.design.parts[s], 'tuck'), legs = of('legs'), feet = of('feet'), top = of('torso'), into = new Map();
  if (legs && feet && (tuck('legs') > 0 || tuck('legs') < 0 && gfTall(feet.mesh.userData.c3d.gar))) into.set(legs, feet); const bot = legs || of('skirt'); if (top && bot && tuck('torso') > 0) into.set(top, bot);
  const before = new Map(); L.forEach((m, i) => before.set(m, i)); into.forEach((o, i) => { if (before.get(o) < before.get(i)) { L.splice(L.indexOf(o), 1); L.splice(L.indexOf(i) + 1, 0, o); L.forEach((m, k) => before.set(m, k)); } });
  L.forEach(m => { const P = place(m, done.filter(d => into.get(m) !== d.m)); let sig = m.gfSig; const o = into.get(m); if (o) { gfTuck(P, m, {P: place(o, []), m: o}, now); sig = gfHash(P); } done.push({m, P, sig, surf: null}); });
  // hair goes under a hat, a hood or a helmet
  const hat = done.find(d => d.m.slot === 'head' && !/^(?!.*helmet).*horn/i.test(d.m.name)); { const map = hat ? gfHatMap(B, now, hat) : null; if (map) done.filter(d => d.m.slot === 'hair').forEach(d => { const G = d.m.mesh.userData.c3d.gar, F = gfInside(d.P, G.id, G.A, map); if (F) for (let i = 0; i < F.length; i++) d.P[i] += F[i]; }); gfOwnHair(ch, map, now); }
  done.forEach(d => gfWrite(ch, d.m, d.P)); gfUnder(ch, now, done); }
function gfHash(P) { let h = 7; for (let i = 0; i < P.length; i += 5) h = (h * 31 + Math.round(P[i] * 1e5)) | 0; return P.length + '.' + h; }
/* only the worn pieces are placed again: the body, its flesh and its rig stay exactly as they are */
function gfReplace(ch) { if (!ch.gfW || !ch.gfNowC) return false; gfPlaceAll(ch, true); ch.meshes.forEach(m => { if (m.mesh.userData.c3d.gar) gfClothBake(ch, m); }); c3dLooks(ch); ch.swKey = ++c3dSwingSetup.n; return true; }
/* boots that reach well up the shin */
function gfTall(G) { const J = G.R.J; return !!(J.LeftLeg && J.LeftFoot) && gfTop1(G) > J.LeftFoot.y + (J.LeftLeg.y - J.LeftFoot.y) * .5; }
function gfSurfOf(d) { if (!d.surf) { const g = d.m.mesh.userData.c3d.gar; d.surf = new GfSurf(d.P, gfNormals(d.P, g.I, g.id), g.I); d.surf.g = g.triReg; } return d.surf; }
function gfTuck(P, m, out, now) { const {n, id, A, reg} = m.mesh.userData.c3d.gar, S = gfSurfOf(out), K = new Float32Array(n), T = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { if (id[i] !== i) continue; const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], h = now.surf.near(x, y, z, .15, 0, 0, 0, -2, reg[i]); if (!h) continue; const bx = h.x, by = h.y, bz = h.z, a = h.nx, b = h.ny, c = h.nz; T[i * 3] = bx + a * .002 - x; T[i * 3 + 1] = by + b * .002 - y; T[i * 3 + 2] = bz + c * .002 - z;
    const o = S.near(bx, by, bz, .1, 0, 0, 0, -2, reg[i]); if (!o) continue; const ex = o.x - bx, ey = o.y - by, ez = o.z - bz, s = ex * a + ey * b + ez * c; if (Math.hypot(ex - a * s, ey - b * s, ez - c * s) < .012 + Math.abs(s) * .4) K[i] = 1; }
  gfSmooth(K, 1, id, A, 2); for (let i = 0; i < n; i++) { const j = id[i], k = Math.min(1, K[j] * 1.3); for (let e = 0; e < 3; e++) P[i * 3 + e] += T[j * 3 + e] * k; } }
/* a shirt whose hem ends just above the trousers (cut on another waist) is let down over them */
function gfHem(P, G, under) { const w = under.find(d => /^(legs|skirt)$/.test(d.m.slot)); if (!w || gfLong(G)) return; let hem = 1e9, y1 = -1e9, top = -1e9; const J = G.R.J, front = (P, i) => Math.abs(P[i * 3]) < .07; for (let i = 0; i < G.n; i++) { if (!front(P, i)) continue; hem = Math.min(hem, P[i * 3 + 1]); y1 = Math.max(y1, P[i * 3 + 1]); } const Q = w.P; for (let i = 0; i < Q.length / 3; i++) if (front(Q, i)) top = Math.max(top, Q[i * 3 + 1]);
  const need = hem - top + .03; if (!(need > 0) || need > .1) return; const r = Math.max(.12, (y1 - hem) * .5); for (let i = 0; i < G.n; i++) P[i * 3 + 1] -= need * (1 - gfS(0, r, P[i * 3 + 1] - hem)) * (G.W1 ? 1 - G.W1[i] : 1); }
function gfPlace(ch, m, B, now, under) { const o = m.mesh, U = o.userData.c3d, G = U.gar, cfg = ch.design.parts[m.slot] || {}, n = G.n, {id, A, I, reg} = G, P = G.P.slice(), v = new THREE.Vector3(), rigid = G.info.rigid, onHead = /^(hair|beard|face|head|eyebrows)$/.test(m.slot);
  if (!now.same) { // the sliders' own moves, from the skin round each point
    if (!G.near) { const get = B.pts || (B.pts = gfPts(B.P, .02)), K = 12, ni = new Uint32Array(n * K), nw = new Float32Array(n * K);
      for (let i = 0; i < n; i++) { if (id[i] !== i) continue; const h = B.surf.near(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], .8, 0, 0, 0, -2, G.reg[i]); if (!h) continue; let l = []; const r = Math.min(.09, .02 + h.d * .7), x = h.x, y = h.y, z = h.z, tri = [B.I[h.t * 3], B.I[h.t * 3 + 1], B.I[h.t * 3 + 2]], uv = [h.u, h.v, h.w];
        get(x, y, z, r, (j, d) => l.push([j, (1 - d / (r * r * 1.001)) ** 2])); if (l.length > K) { l.sort((a, b) => b[1] - a[1]); if (r > .04) { const s = l.length / K; l = Array.from({length: K}, (_, k) => l[Math.floor(k * s)]); } else l.length = K; } if (l.length < 3) l = tri.map((j, k) => [j, uv[k] + 1e-6]);
        let t = 0; l.forEach(q => { t += q[1]; }); l.forEach((q, k) => { ni[i * K + k] = q[0]; nw[i * K + k] = q[1] / t; }); } G.near = {K, ni, nw}; }
    const {K, ni, nw} = G.near, D = new Float32Array(n * 3); for (let i = 0; i < n; i++) { if (id[i] !== i) continue; for (let k = 0; k < K; k++) { const w = nw[i * K + k]; if (!w) continue; const j = ni[i * K + k] * 3; for (let a = 0; a < 3; a++) D[i * 3 + a] += (now.P[j + a] - B.P[j + a]) * w; } }
    if (!G.am) { G.am = new Float32Array(n); for (let i = 0; i < n; i++) G.am[i] = .1 + .8 * gfS(.01, .06, G.dist[id[i]]); } gfSmooth(D, 3, id, A, 8, G.am); if (rigid) gfRigid(P, D); else for (let i = 0; i < n * 3; i++) P[i] += D[i]; }
  // the user's own placement, about the piece's middle
  const st = cfg.stretch || GF_DEF.stretch, pos = cfg.pos || [0, 0, 0], rot = cfg.rot || [0, 0, 0], sc = cfg.scale || 1, moved = sc !== 1 || st.some(x => x !== 1) || pos.some(x => x) || rot.some(x => x);
  const lo = new THREE.Vector3(1e9, 1e9, 1e9), hi = lo.clone().negate(); for (let i = 0; i < n; i++) { v.fromArray(P, i * 3); lo.min(v); hi.max(v); } const c = lo.add(hi).multiplyScalar(.5); G.c = c.toArray();   // its middle: turned and sized about it (the studio's handle sits there)
  if (moved) { const D2 = Math.PI / 180;
    // a stretch in height grows from the piece's fixed end (a skirt from its waist, a hat from its rim)
    const y0 = m.slot === 'head' ? hi.y - 2 * (hi.y - c.y) : /^(feet)$/.test(m.slot) ? 2 * c.y - hi.y : hi.y, Q = new THREE.Matrix4().makeTranslation(c.x + pos[0], c.y + pos[1], c.z + pos[2]).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rot[0] * D2, rot[1] * D2, rot[2] * D2))).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z));
    for (let i = 0; i < n; i++) { v.fromArray(P, i * 3); v.x = c.x + (v.x - c.x) * sc * st[0]; v.z = c.z + (v.z - c.z) * sc * st[2]; v.y = c.y + (v.y - c.y) * sc; v.y = y0 + (v.y - y0) * st[1]; v.applyMatrix4(Q).toArray(P, i * 3); } }
  if (rigid) return P;
  if (now.SK && !onHead) { const I4 = new THREE.Matrix4(); c3dOverBase(now.SK, P, I4, I4, {array: I}); for (let i = 0; i < n; i++) if (id[i] !== i) for (let k = 0; k < 3; k++) P[i * 3 + k] = P[id[i] * 3 + k]; }   // over a breast set of its own (char3d.js c3dBaseFront)
  if (m.slot === 'torso' && gfNum(cfg, 'tuck') < 1) { if (!G.W1) { G.W1 = new Float32Array(n); for (let i = 0; i < n; i++) G.W1[i] = reg[i] & 12 ? 1 : 0; gfSmooth(G.W1, 1, id, A, 3); } gfHem(P, G, under); }   // (never the sleeves)
  // tighter / looser: the space to the skin
  const tg = gfNum(cfg, 'tight'); if (tg) { const D = new Float32Array(n * 3), k = tg < 0 ? 1 + tg : 1 + tg * 2, add = tg > 0 ? tg * .012 : 0;
    for (let i = 0; i < n; i++) { if (id[i] !== i) continue; const h = now.surf.near(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], .12, 0, 0, 0, -2, G.reg[i]); if (!h) continue; const f = 1 - gfS(.05, .12, h.d), s = (P[i * 3] - h.x) * h.nx + (P[i * 3 + 1] - h.y) * h.ny + (P[i * 3 + 2] - h.z) * h.nz, w = (Math.max(0, s) * (k - 1) + add) * f; D[i * 3] = h.nx * w; D[i * 3 + 1] = h.ny * w; D[i * 3 + 2] = h.nz * w; }
    gfSmooth(D, 3, id, A, 6); for (let i = 0; i < n * 3; i++) P[i] += D[i]; }
  const sm = gfNum(cfg, 'smooth'); if (sm > .3) { const am = new Float32Array(n).fill(.5); gfSmooth(P, 3, id, A, Math.round((sm - .3) * 24), am); }
  const gap = gfNum(cfg, 'gap') / 1000, con = gfNum(cfg, 'conform');
  const fine = /^(hands|socks)$/.test(m.slot);
  if (con > 0 && gap >= 0 && !ch.gfFast) { const lay = onHead || fine ? [] : under.filter(d => !/^(hair|face|beard|head|eyebrows)$/.test(d.m.slot)).map(d => { return {S: gfSurfOf(d), gap: .003, deep: .035, side: now.surf, own: .4}; });
    if (lay.length) gfPush(P, G, lay, con, true);   // off the layers below: a calm lift (they are drawn deeper anyway) ...
    gfPush(P, G, [{S: now.surf, gap: onHead ? Math.min(gap, .0015) : gap, deep: fine ? .02 : .09, own: onHead ? .3 : fine ? .2 : 1}], con); }   // ... then off the skin, exactly
  if (G.seam) gfMend(P, G);
  // long hair falls over the shoulders and the back, outside whatever is worn there
  if (m.slot === 'hair' && con > 0 && !ch.gfFast) gfPush(P, G, [{S: now.surf, gap: .006, deep: .1, own: .3, reg: 13}].concat(under.filter(d => /^(torso|outer)$/.test(d.m.slot) && !d.m.mesh.userData.c3d.gar.info.rigid).map(d => ({S: gfSurfOf(d), gap: .007, deep: .1, side: now.surf, own: .3, reg: 13}))), con);
  return P; }
/* push the cloth out of what it lies on: its points, its edges' middles and its faces' middles, spread to the points next
   to them, a few rounds. A piece of several layers (a shirt under dungarees) keeps them apart: each point's
   own distance to the skin it was cut on counts on top of the gap. soft = lifted along the skin's direction and widely spread: seams, buttons
   and pockets of the layer below do not press through as creases. side = a layer below has cloth on both of its sides: only its outside (away from the skin) counts */
function gfPush(P, G, on, con, soft) { const {n, I, id, A, reg, dist, inside, fk} = G, own = i => Math.min(.01, .6 * dist[i]), D = new Float32Array(n), V = new Float32Array(n * 3), b = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [.5, .5, 0], [0, .5, .5], [.5, 0, .5], [.334, .333, .333]];
  const NS = new Float32Array(n * 3); if (G.ov && G.ov.i.length) for (let i = 0; i < n; i++) { if (id[i] !== i) continue; const h = on[0].S.near(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], .1, 0, 0, 0, -2, reg[i]); if (h) { NS[i * 3] = h.nx; NS[i * 3 + 1] = h.ny; NS[i * 3 + 2] = h.nz; } }
  gfKeepOver(P, G, NS);
  for (let round = 0; round < (soft ? 3 : 5); round++) { D.fill(0); V.fill(0); let any = 0; const last = round > 2, done = new Uint8Array(n);
    for (const L of on) { const S = L.S; done.fill(0); for (let t = 0; t < I.length; t += 3) { const q = [id[I[t]], id[I[t + 1]], id[I[t + 2]]], ins = inside[q[0]] || inside[q[1]] || inside[q[2]];
        for (let e = 0; e < b.length; e++) { const w = b[e]; if (e < 3) { if (done[q[e]] || inside[q[e]]) continue; done[q[e]] = 1; } else if (ins) continue;
          const x = P[q[0] * 3] * w[0] + P[q[1] * 3] * w[1] + P[q[2] * 3] * w[2], y = P[q[0] * 3 + 1] * w[0] + P[q[1] * 3 + 1] * w[1] + P[q[2] * 3 + 1] * w[2], z = P[q[0] * 3 + 2] * w[0] + P[q[1] * 3 + 2] * w[1] + P[q[2] * 3 + 2] * w[2];
          const h = S.near(x, y, z, L.deep, 0, 0, 0, -2, L.reg || w[0] && reg[q[0]] | w[1] && reg[q[1]] | w[2] && reg[q[2]]); if (!h) continue; let nx = h.nx, ny = h.ny, nz = h.nz, sx = nx, sy = ny, sz = nz;
          if (L.side) { const k = L.side.near(h.x, h.y, h.z, .2); if (!k) continue; const a = h.x - k.x, c = h.y - k.y, d = h.z - k.z, dd = Math.hypot(a, c, d), s = dd > .004 ? a * nx + c * ny + d * nz : k.nx * nx + k.ny * ny + k.nz * nz; if (s < 0) { nx = -nx; ny = -ny; nz = -nz; } sx = k.nx; sy = k.ny; sz = k.nz; }
          const s = (x - h.x) * nx + (y - h.y) * ny + (z - h.z) * nz; const gp = L.gap + (own(q[0]) * w[0] + own(q[1]) * w[1] + own(q[2]) * w[2]) * L.own; if (s >= gp) continue; const off = Math.hypot(x - h.x - s * nx, y - h.y - s * ny, z - h.z - s * nz); if (off > .02 + Math.abs(s) * .5) continue;   // beside an edge of the surface, not over it
          if (e > 2 && s < -.02) continue;   /* a face that cuts right through a limb (a robe's inner wall) is not cloth lying on it */ const p = (gp - s) * con * (fk ? 1 - (fk[q[0]] * w[0] + fk[q[1]] * w[1] + fk[q[2]] * w[2]) : 1); if (p < 1e-5) continue; any++; for (let k = 0; k < 3; k++) { if (!w[k]) continue; const j = q[k]; if (p > D[j]) { D[j] = p; V[j * 3] = (soft ? sx : nx) * p; V[j * 3 + 1] = (soft ? sy : ny) * p; V[j * 3 + 2] = (soft ? sz : nz) * p; } } } } }
    if (!any) break; const F = V.slice(); if (soft) { const K = G.half9 || (G.half9 = new Float32Array(n).fill(.9)), m = new Float32Array(n); for (let i = 0; i < n; i++) m[i] = D[i] > 0 ? 1 : 0; gfSmooth(F, 3, id, A, 12, K); gfSmooth(m, 1, id, A, 12, K); for (let i = 0; i < n; i++) { const u = m[id[i]], q = u > .02 ? gfS(.02, .35, u) / u : 0; for (let k = 0; k < 3; k++) F[i * 3 + k] *= q; } }
    else if (!last) { gfSmooth(F, 3, id, A, round ? 2 : 5);
      for (let i = 0; i < n; i++) { if (id[i] !== i || !(D[i] > 0)) continue; const l = (F[i * 3] * V[i * 3] + F[i * 3 + 1] * V[i * 3 + 1] + F[i * 3 + 2] * V[i * 3 + 2]) / D[i], miss = D[i] - l; if (miss > 0) for (let k = 0; k < 3; k++) F[i * 3 + k] += V[i * 3 + k] / D[i] * miss; } }
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) P[i * 3 + k] += F[id[i] * 3 + k]; gfKeepOver(P, G, NS); } }
/* what a hat leaves room for: from the middle of the skull outward, how far to the hat, per direction (0 = open there) */
const GF_HM = [96, 48];
function gfHatMap(B, now, hat) { const hb = B.bones.map(b => rtCanon(rtRole(b).name) === 'Head'), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; let any = 0; for (let i = 0; i < B.n; i++) { let w = 0; for (let k = 0; k < 4; k++) if (hb[B.W[(i * 4 + k) * 2]]) w += B.W[(i * 4 + k) * 2 + 1]; if (w < .8) continue; any++; for (let k = 0; k < 3; k++) { const v = now.P[i * 3 + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; } } if (any < 20) return null;
  const c = [0, 1, 2].map(k => (lo[k] + hi[k]) / 2), [U, V] = GF_HM, R = new Float32Array(U * V), P = hat.P, I = hat.m.mesh.userData.c3d.gar.I, M = {c, R, skin: now.surf};
  for (let t = 0; t < I.length; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, d = I[t + 2] * 3, e = Math.max(Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]), Math.hypot(P[a] - P[d], P[a + 1] - P[d + 1], P[a + 2] - P[d + 2]), Math.hypot(P[d] - P[b], P[d + 1] - P[b + 1], P[d + 2] - P[b + 2])), n = Math.min(24, Math.ceil(e / .004) + 1);
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) { const u = i / n, v = j / n, w = 1 - u - v, q = gfHatCell(M, P[a] * u + P[b] * v + P[d] * w, P[a + 1] * u + P[b + 1] * v + P[d + 1] * w, P[a + 2] * u + P[b + 2] * v + P[d + 2] * w); if (!R[q.i] || q.r < R[q.i]) R[q.i] = q.r; } }
  // the nearest of the directions beside it too: a lock's wide faces must not cut the corner
  const O = R.slice(); for (let y = 0; y < V; y++) for (let x = 0; x < U; x++) { const i = y * U + x; if (!O[i]) continue; for (let e = -1; e < 2; e++) for (let f = -1; f < 2; f++) { const yy = y + e; if (yy < 0 || yy >= V) continue; const v = O[yy * U + (x + f + U) % U]; if (v && v < R[i]) R[i] = v; } } return M; }
function gfHatCell(M, x, y, z) { const [U, V] = GF_HM; x -= M.c[0]; y -= M.c[1]; z -= M.c[2]; const r = Math.hypot(x, y, z) || 1e-6; return {r, i: Math.min(V - 1, Math.floor(Math.acos(Math.max(-1, Math.min(1, y / r))) / Math.PI * V)) * U + Math.min(U - 1, Math.floor((Math.atan2(z, x) / Math.PI + 1) / 2 * U))}; }
/* hair that sticks through a hat is drawn in under it; what hangs out below follows softly. Its moves, or null */
function gfInside(P, id, A, M) { const n = id.length, F = new Float32Array(n * 3), on = new Uint8Array(n); let any = 0; for (let i = 0; i < n; i++) { if (id[i] !== i) continue; const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], q = gfHatCell(M, x, y, z), R = M.R[q.i]; if (!R) continue; on[i] = 1; const s = q.r - (R - .01); if (s <= 0) continue; any++; const k = -Math.min(s, q.r * .9) / q.r; F[i * 3] = (x - M.c[0]) * k; F[i * 3 + 1] = (y - M.c[1]) * k; F[i * 3 + 2] = (z - M.c[2]) * k; }
  if (!any) return null; const K = F.slice(); gfSmooth(F, 3, id, A, 4); for (let i = 0; i < n; i++) { const j = id[i], k = on[j] ? K : F; for (let a = 0; a < 3; a++) F[i * 3 + a] = k[j * 3 + a]; }
  // never into the scalp (a bald gap under the rim), as far as the hat leaves room
  const G = F.slice(); for (let i = 0; i < n; i++) { if (id[i] !== i) continue; const f = i * 3; if (Math.abs(F[f]) + Math.abs(F[f + 1]) + Math.abs(F[f + 2]) < 1e-4) continue; const x = P[f] + F[f], y = P[f + 1] + F[f + 1], z = P[f + 2] + F[f + 2], h = M.skin.near(x, y, z, .06); if (!h) continue; const s = .004 - ((x - h.x) * h.nx + (y - h.y) * h.ny + (z - h.z) * h.nz); if (s <= 0 || s > .06) continue;
    const X = x + h.nx * s, Y = y + h.ny * s, Z = z + h.nz * s, q = gfHatCell(M, X, Y, Z), R = M.R[q.i]; if (R && q.r > R - .002) continue; G[f] = X - P[f]; G[f + 1] = Y - P[f + 1]; G[f + 2] = Z - P[f + 2]; }
  for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) F[i * 3 + a] = G[id[i] * 3 + a]; return F; }
/* the model's own hair under a hat: its mesh stays as it is, the shader draws it in (c3dX.w 1.25 = a move before skinning) */
function gfOwnHair(ch, M, now) { ch.meshes.forEach(m => { if (m.kind !== 'base' || gfOwnSlot(m) !== 'hair') return; const o = m.mesh, g = o.geometry, n = g.attributes.position.count, had = o.userData.gfHat; if (!M || gfOwnHidden(ch, m)) { if (had) { gfAttr(g); o.userData.gfHat = 0; } return; }
    const P = new Float32Array(n * 3), v = new THREE.Vector3(); for (let i = 0; i < n; i++) v.fromBufferAttribute(g.attributes.position, i).applyMatrix4(o.bindMatrix).toArray(P, i * 3); if (!m.gfT || m.gfT.id.length !== n) { const id = gfWeld(P), I = g.index ? g.index.array : Uint32Array.from({length: n}, (_, i) => i); m.gfT = {id, A: gfAdj(n, I, id)}; }
    const F = gfInside(P, m.gfT.id, m.gfT.A, M); gfAttr(g); o.userData.gfHat = 1; if (!F) return; const a = g.attributes.c3dX, L = new THREE.Matrix3().setFromMatrix4(o.bindMatrix).invert(); for (let i = 0; i < n; i++) { v.fromArray(F, i * 3); if (v.lengthSq() < 1e-10) continue; v.applyMatrix3(L); a.array[i * 4] = v.x; a.array[i * 4 + 1] = v.y; a.array[i * 4 + 2] = v.z; a.array[i * 4 + 3] = 1.25; } a.needsUpdate = true; }); }
/* model space -> the mesh's own rest shape */
function gfWrite(ch, m, P) { const o = m.mesh, g = o.geometry, G = o.userData.c3d.gar, pa = g.attributes.position, na = g.attributes.normal, Mi = o.bindMatrix.clone().invert(), N3 = new THREE.Matrix3().getNormalMatrix(Mi), N = gfNormals(P, G.I, G.id), v = new THREE.Vector3();
  // between the legs the surface turns sharply (thigh to thigh): shaded as it is, a wide step shows a jagged light patch there.
  // The directions are averaged over the fold, so the light runs across it in one calm line
  if (m.slot === 'legs' && G.R.J.LeftUpLeg) { if (!G.fold) { const c = G.R.J.LeftUpLeg, w = Math.abs(c.x) * 1.9; G.fold = new Float32Array(G.n); for (let i = 0; i < G.n; i++) G.fold[i] = .95 * gfS(w, w * .55, Math.hypot(G.G0[i * 3], G.G0[i * 3 + 1] - c.y + .06, G.G0[i * 3 + 2] * .5)); } gfSmooth(N, 3, G.id, G.A, 24, G.fold); }
  for (let i = 0; i < G.n; i++) { v.fromArray(P, i * 3).applyMatrix4(Mi).toArray(pa.array, i * 3); v.fromArray(N, i * 3).applyMatrix3(N3).normalize().toArray(na.array, i * 3); }
  pa.needsUpdate = na.needsUpdate = true; g.computeBoundingSphere(); G.now = P; }

/* ------------------------------------------------------------------ 4. skin under cloth: drawn deeper, never cut --- */
const GF_UNDER = {deep: .018, pull: .003, ray: .05, loose: .16, foot: 2.5, far: 6, shirt: 4.8, move: 5.2, fit: 6, slimAt: 4.2, slim: .015, ink: .009, back: .015, hair: 2.2, robe: 3, away: 7, hem: 1.5};   // away: the far side of a moving skirt, behind the legs in it. m: how much deeper covered skin is drawn, how far it is drawn in, how far off cloth counts (loose = a skirt); x for a foot in a shoe; how much deeper a garment's outline is drawn (so one layer's never shows through the next)
/* the points a little further in: a layer that lies inside the one meant to be under it is still over it */
const gfBack = (P, N, d) => { const Q = new Float32Array(P.length); for (let i = 0; i < P.length; i++) Q[i] = P[i] - N[i] * d; return Q; };
function gfUnder(ch, now, done) { const B = gfBody(ch), on = ch.design.hide_skin !== false && done.length, hit = new Uint8Array(B.n), foot = new Uint8Array(B.n), loose = new Uint8Array(B.n);
  if (on) done.forEach(d => { if (/^(hair|beard|eyebrows)$/.test(d.m.slot) || d.m.mesh.userData.c3d.gar.info.sheer) return; c3dXferCoverRay(now.P, now.N, B.n, d.P, {count: d.m.mesh.userData.c3d.gar.I.length, array: d.m.mesh.userData.c3d.gar.I}, /^(feet|hands|socks)$/.test(d.m.slot) ? foot : d.m.mesh.userData.c3d.gar.info.cloth >= .5 ? loose : hit, d.m.mesh.userData.c3d.gar.info.cloth >= .5 ? GF_UNDER.loose : GF_UNDER.ray); });   // a foot in a shoe is squeezed more
  if (on) { // an arm hanging beside a skirt is not under it: only cloth close round it counts
    const arm = i => B.reg[i] & 12, free = []; for (let i = 0; i < B.n; i++) if (arm(i) && loose[i]) { loose[i] = 0; free.push(i); } if (free.length) { const h = new Uint8Array(B.n).fill(1); free.forEach(i => { h[i] = 0; }); done.forEach(d => { const g = d.m.mesh.userData.c3d.gar; if (g.info.cloth >= .5 && d.m.slot !== 'skirt') c3dXferCoverRay(now.P, now.N, B.n, d.P, {count: g.I.length, array: g.I}, h, .11); }); free.forEach(i => { loose[i] = h[i]; }); }
    // under an arm or in the bend of an elbow the skin faces skin, not cloth: skin with covered skin all round it is covered
    if (done.some(d => /^(torso|outer)$/.test(d.m.slot))) { const f = Float32Array.from(loose); gfSmooth(f, 1, B.id, B.A || (B.A = gfAdj(B.n, B.I, B.id)), 14); const f2 = Float32Array.from(hit); gfSmooth(f2, 1, B.id, B.A, 14); for (let i = 0; i < B.n; i++) { if (f[B.id[i]] > .5) loose[i] = 1; if (f2[B.id[i]] > .5) hit[i] = 1; } }
    // between the legs the skin faces the ground or the other leg: skin with covered skin all round it is covered
    if (done.some(d => d.m.slot === 'legs')) { const f = Float32Array.from(hit); gfSmooth(f, 1, B.id, B.A || (B.A = gfAdj(B.n, B.I, B.id)), 10); for (let i = 0; i < B.n; i++) if (!(B.reg[i] & 14) && f[B.id[i]] > .35) hit[i] = 1; } }
  // a layer of cloth under a robe / skirt / jacket is drawn deeper too (kept for gfClothBake, which writes it)
  done.forEach((d, i) => { d.m.gfDeep = null; if (!on || /^(hair|beard|eyebrows|face|head)$/.test(d.m.slot)) return; const G = d.m.mesh.userData.c3d.gar, up = done.slice(i + 1).filter(e => /^(outer|torso|skirt|legs|feet)$/.test(e.m.slot) && !e.m.mesh.userData.c3d.gar.info.sheer), hair = /^(torso|outer)$/.test(d.m.slot) && done.find(e => e.m.slot === 'hair'); if (!up.length && !hair) return; const H = new Uint8Array(G.n), N = gfNormals(d.P, G.I, G.id), back = gfBack(d.P, N, GF_UNDER.back); up.forEach(e => { const g = e.m.mesh.userData.c3d.gar; c3dXferCoverRay(back, N, G.n, e.P, {count: g.I.length, array: g.I}, H, GF_UNDER.back + (g.info.cloth >= .5 ? GF_UNDER.loose : GF_UNDER.ray)); }); { const f = Float32Array.from(H); gfSmooth(f, 1, G.id, G.A, 8); for (let i = 0; i < G.n; i++) if (f[G.id[i]] > .35) H[i] = 1; }
    if (d.m.slot === 'feet' && !up.some(e => !(e.m.mesh.userData.c3d.gar.info.cloth >= .5))) for (let i = 0; i < G.n; i++) if (H[i]) H[i] = 3;   // 3 = a shoe under a long skirt or robe only: in a stride it is out in the open
    if (hair) { const g = hair.m.mesh.userData.c3d.gar, h = new Uint8Array(G.n); c3dXferCoverRay(gfBack(d.P, N, .04), N, G.n, hair.P, {count: g.I.length, array: g.I}, h, .1); for (let i = 0; i < G.n; i++) if (h[i] && !H[i]) H[i] = 2; }   // 2 = under hair: swinging, it may dip into the cloth
    d.m.gfDeep = H; });   // (a pleat faces sideways: covered when what is round it is)
  // skin is always drawn deeper than the layer right over it, also where that layer reaches further under the next one than the skin does
  done.forEach(d => { const H = d.m.gfDeep; if (!H) return; const g = d.m.mesh.userData.c3d.gar, T = []; for (let t = 0; t < g.I.length; t += 3) if (H[g.I[t]] || H[g.I[t + 1]] || H[g.I[t + 2]]) T.push(g.I[t], g.I[t + 1], g.I[t + 2]); if (T.length) c3dXferCoverRay(now.P, now.N, B.n, d.P, {count: T.length, array: T}, loose, GF_UNDER.ray); });
  // under trousers a spot of skin with only covered skin round it (between the waistband and the knee) lies a hair outside
  // the cloth there: covered as well. Cuffs, a bare belly or a short leg reach past those heights and stay
  if (on && ch.gfW && ch.bones.LeftUpLeg && ch.bones.LeftLeg && done.some(d => d.m.slot === 'legs')) { const J = b => new THREE.Vector3().setFromMatrixPosition(ch.gfW.get(b)).y, y1 = J(ch.bones.LeftUpLeg) + .08, y0 = J(ch.bones.LeftLeg), A = B.A || (B.A = gfAdj(B.n, B.I, B.id)), cov = new Uint8Array(B.n), seen = new Uint8Array(B.n);
    for (let i = 0; i < B.n; i++) if (hit[i] || loose[i] || foot[i]) cov[B.id[i]] = 1; const isle = new Uint8Array(B.n);
    for (let i = 0; i < B.n; i++) { if (B.id[i] !== i || cov[i] || seen[i]) continue; const q = [i]; seen[i] = 1; let ok = true; for (let k = 0; k < q.length; k++) { const v = q[k], y = now.P[v * 3 + 1]; if (y > y1 || y < y0 || B.reg[v] & 12) ok = false; for (let e = A.st[v]; e < A.st[v + 1]; e++) { const w = B.id[A.L[e]]; if (!cov[w] && !seen[w]) { seen[w] = 1; q.push(w); } } } if (ok) q.forEach(v => { isle[v] = 1; }); }
    for (let i = 0; i < B.n; i++) if (isle[B.id[i]]) hit[i] = 1; }
  // a foot in a shoe: drawn in to fit the room there is, and its front always counts as covered
  const shoe = on && ch.gfW && done.find(d => d.m.slot === 'feet'), off = shoe ? new Map() : null, v = new THREE.Vector3(); ch.gfRoom = shoe ? gfShoeRoom(ch, shoe) : null;
  if (shoe) for (let i = 0; i < B.n; i++) { const b = B.reg[i] & 48; if (b !== 16 && b !== 32) continue; const f = ch.gfRoom(now.P[i * 3], now.P[i * 3 + 1], now.P[i * 3 + 2], b); if (!f) continue; if (Math.abs(f[0]) + Math.abs(f[1]) + Math.abs(f[2]) > 1e-4) off.set(i, f); if (f[3]) foot[i] = 1; }
  // the legs behind the front opening of a robe: in a stride the cloth closes over them, so they are drawn a little deeper as well
  const robe = on ? done.filter(d => { const g = d.m.mesh.userData.c3d.gar; return g.info.cloth >= .5 && /^(outer|torso|skirt)$/.test(d.m.slot) && gfLong(g); }) : [], hemY = robe.length ? robe.reduce((a, d) => { for (let i = 1; i < d.P.length; i += 3) a = Math.min(a, d.P[i]); return a; }, 1e9) : 1e9;
  // well inside its clothes the skin below the chest is drawn slimmer and deeper too: a sharply bent knee, the hip crease or
  // the belly under the hem of a top pushes through otherwise. Near an edge of the covered skin (cuffs, a bare belly) and
  // higher up (necklines) it stays where it is: that skin can be seen. Never a foot: a toe is thinner than the slimming, it would come out on its other side
  const fit = new Float32Array(B.n); if (on && ch.gfW && ch.bones.Hips) { const J = b => new THREE.Vector3().setFromMatrixPosition(ch.gfW.get(b)).y, hy = J(ch.bones.Hips), ay = ch.bones.LeftFoot ? J(ch.bones.LeftFoot) : -1, ny = ch.bones.Neck ? J(ch.bones.Neck) : hy + .45, f = new Float32Array(B.n);
    for (let i = 0; i < B.n; i++) f[i] = hit[i] || loose[i] || foot[i] ? 1 : 0; gfSmooth(f, 1, B.id, B.A || (B.A = gfAdj(B.n, B.I, B.id)), 6);
    for (let i = 0; i < B.n; i++) if (!(B.reg[i] & 12)) fit[i] = gfS(.8, .97, f[B.id[i]]) * gfS(ay, ay + .08, now.P[i * 3 + 1]) * gfS(hy + (ny - hy) * .5, hy + (ny - hy) * .3, now.P[i * 3 + 1]) * GF_UNDER.fit; }
  const fy = on && ch.gfW && ch.bones.LeftFoot ? new THREE.Vector3().setFromMatrixPosition(ch.gfW.get(ch.bones.LeftFoot)).y + .02 : -1e9, low = on ? i => (B.reg[i] & 48) && now.P[i * 3 + 1] < fy : null;
  const bare = i => on && (B.reg[i] & 48) && loose[i] && !hit[i];   // a leg under a skirt or a robe swings out into view: deeper, never slimmer
  B.parts.forEach(p => { const g = p.m.mesh.geometry, L = new THREE.Matrix3().setFromMatrix4(p.m.mesh.bindMatrix).invert(); let a = g.attributes.c3dX; if (!a || a.count !== p.n) g.setAttribute('c3dX', a = new THREE.BufferAttribute(new Float32Array(p.n * 4), 4)); for (let i = 0; i < p.n; i++) { const o = off && off.get(p.at + i); v.set(0, 0, 0); if (o) v.set(o[0], o[1], o[2]).applyMatrix3(L); v.toArray(a.array, i * 4); a.array[i * 4 + 3] = -(bare(p.at + i) ? 10 : 0) - Math.min(low && low(p.at + i) ? GF_UNDER.slimAt : 9, Math.max(foot[p.at + i] ? GF_UNDER.foot : 0, robe.length && (B.reg[p.at + i] & 48) && now.P[(p.at + i) * 3 + 1] > hemY ? GF_UNDER.robe : 0, loose[p.at + i] ? (B.reg[p.at + i] & 12 ? 5.4 : GF_UNDER.far) : 0, hit[p.at + i], fit[p.at + i])); } a.needsUpdate = true; });
  ch.gfCovered = hit.reduce((x, y, i) => x + (y || foot[i] || loose[i]), 0); }
/* shader lines shared by every material of a character. ONE extra vertex attribute (a body with 8 shape keys has room for
   no more): c3dX.w < 0 = skin under cloth (-w = how much), 1 = nothing (also what a mesh without it reads), 1.25 = own hair
   under a hat (xyz = a move before skinning), >= 2 = moving
   cloth: xyz = its offset after skinning, w = 2 + its normal (octahedral, 11 bits a side) ; below -50 = moving cloth
   that lies under another layer: -(that number + 100) */
const GF_OCT = 2047;
function gfShader(vs, ink) { return 'attribute vec4 c3dX;\n' + vs
  .replace('void main() {', 'void main() {\nfloat c3dScl = length( modelMatrix[ 1 ].xyz );\nfloat c3dW = c3dX.w < -50.0 ? - c3dX.w - 100.0 : c3dX.w; float c3dUnder = c3dX.w < -50.0 ? ' + GF_UNDER.move.toFixed(1) + ' : clamp( c3dX.w < -9.5 ? - c3dX.w - 10.0 : - c3dX.w, 0.0, 6.0 ); float c3dSlim = c3dX.w < -9.5 ? 0.0 : max( c3dUnder - ' + GF_UNDER.slimAt.toFixed(1) + ', 0.0 ); float c3dAway = 0.0;')
  .replace('#include <skinnormal_vertex>', ['#include <skinnormal_vertex>', 'if ( c3dW > 1.5 ) { float c3dN = c3dW - 2.0; float c3dI = 1.0; if ( c3dN >= 4194304.0 ) { c3dN -= 4194304.0; c3dI = -1.0; } float c3dB = floor( c3dN / 2048.0 ); vec2 c3dO = vec2( c3dN - c3dB * 2048.0, c3dB ) / ' + GF_OCT + '.0 * 2.0 - 1.0;',
    'vec3 c3dV = vec3( c3dO, 1.0 - abs( c3dO.x ) - abs( c3dO.y ) ); float c3dT = max( - c3dV.z, 0.0 ); c3dV.x += c3dV.x >= 0.0 ? - c3dT : c3dT; c3dV.y += c3dV.y >= 0.0 ? - c3dT : c3dT; objectNormal = normalize( c3dV ); c3dAway = - c3dI; }'].join('\n'))
  .replace('#include <begin_vertex>', '#include <begin_vertex>\nif ( c3dW > 1.1 && c3dW < 1.4 || c3dX.w < 0.0 && c3dX.w > -50.0 ) transformed += c3dX.xyz;')
  .replace('#include <skinning_vertex>', '#include <skinning_vertex>\nif ( c3dW > 1.5 ) transformed += c3dX.xyz;\ntransformed -= normalize( objectNormal ) * ( min( c3dUnder, 2.5 ) * ' + GF_UNDER.pull.toFixed(4) + ' + c3dSlim * ' + GF_UNDER.slim.toFixed(4) + ' );')   // slimmer under loose cloth (drawn only): a bent elbow or knee would stick out beside a wide sleeve
  .replace('#include <project_vertex>', '#include <project_vertex>\nif ( c3dAway != 0.0 ) c3dUnder += smoothstep( 0.3, 0.75, c3dAway * dot( normalize( mat3( modelViewMatrix ) * objectNormal ), - normalize( mvPosition.xyz ) ) ) * ' + GF_UNDER.away.toFixed(1) + ';\nif ( c3dUnder > 0.0 ) gl_Position = projectionMatrix * vec4( mvPosition.xyz * ( 1.0 + c3dUnder * ' + (ink ? GF_UNDER.deep * 1.6 : GF_UNDER.deep).toFixed(4) + ' * c3dScl / max( length( mvPosition.xyz ), 0.001 ) ), 1.0 );' + (ink ? '\nelse if ( c3dInkD > 0.0 ) gl_Position = projectionMatrix * vec4( mvPosition.xyz * ( 1.0 + c3dInkD * c3dScl / max( length( mvPosition.xyz ), 0.001 ) ), 1.0 );' : '')); }

/* ------------------------------------------------------------------ hooks for char3d.js --------------------------- */
/* what a part file is: the body it was cut on + how it behaves. Wardrobe files say so themselves (glTF extras) */
function gfInfo(ch, file, scene) { const e = scene && scene.userData && scene.userData.pb_garment, pi = c3dPartInfo(file);
  if (e) return Object.assign({}, e, {ref: GF_BODY[e.body] || GF_BODY.Female});
  if (C3D_XFER_SRC.indexOf(pi.src) < 0) return null;
  return {name: pi.name, slot: pi.slot, old: 1, ref: c3dXferBody(ch, file), layer: GF_LAYER[pi.slot] || 5, rigid: /^(face|head)$/.test(pi.slot) ? 1 : 0, cloth: pi.slot === 'skirt' ? 1 : 0}; }
/* the character's own pieces a worn part takes the place of (hidden while it is worn, back when it comes off; ticking the
   piece on again in the studio = base_meshes[name].keep) */
function gfOwnHidden(ch, m) { const d = ch.design; if (d.auto_own === false || m.kind !== 'base') return false; const own = gfOwnSlot(m); if (!own) return false; const c = d.base_meshes[m.name]; if (c && c.keep) return false;
  if (own === 'hair') return !!d.parts.hair; if (d.parts[own]) return true;
  return ch.meshes.some(x => { const G = x.mesh.userData.c3d.gar; if (!G) return false; const s = G.info.slot, long = gfLong(G); return own === 'torso' ? s === 'outer' : own === 'legs' || own === 'skirt' ? long && /^(torso|outer)$/.test(s) || s === 'legs' || s === 'skirt' && own === 'legs' : own === 'socks' ? s === 'feet' && G.R.J.LeftLeg && gfTop1(G) > G.R.J.LeftLeg.y * .8 : false; }); }
const gfTop1 = G => { let y = -1e9; for (let i = 1; i < G.G0.length; i += 3) y = Math.max(y, G.G0[i]); return y; };
/* reaches down over the hips to at least the upper thigh (a dress, a robe, a suit) */
function gfLong(G) { if (G.long != null) return G.long; const J = G.R.J, lim = J.LeftUpLeg && J.LeftLeg ? J.LeftUpLeg.y * .6 + J.LeftLeg.y * .4 : .7; let y = 1e9; for (let i = 0; i < G.n; i++) if (Math.abs(G.G0[i * 3]) < .2) y = Math.min(y, G.G0[i * 3 + 1]); return G.long = y < lim; }
/* a garment's binds follow the new rest skeleton (its points are placed by gfPlaceAll) */
function gfBind(m, W) { const o = m.mesh, U = o.userData.c3d, sk = o.skeleton; for (let j = 0; j < U.n0; j++) sk.boneInverses[j].copy(W.get(sk.bones[j]) || new THREE.Matrix4()).invert(); if (!U.ink.parent && o.parent) o.parent.add(U.ink); }

/* ------------------------------------------------------------------ 5. moving cloth ------------------------------- */
/* how much a worn part moves: the user's own setting, else what the piece says it does */
function gfSwing(ch, m) { const c = ch.design.parts[m.slot] || {}, G = m.mesh.userData.c3d.gar; if (c.swing != null) return c3dNum(c.swing, 0, 0, 1); return G ? c3dNum(G.info.slot === 'hair' ? G.info.swing : G.info.cloth, 0, 0, 1) : 0; }
/* Which points are free: a skirt / dress / robe from the hips down, sleeves and loose bits by how far they stand off the
   skin. Free points keep to within `max` of where the body's skinning puts them. Stored on the geometry (typed arrays,
   shared by every copy of the character): */
function gfClothBake(ch, m) { const o = m.mesh, U = o.userData.c3d, G = U.gar, g = o.geometry, cfg = ch.design.parts[m.slot] || {}, amt = ch.design.swing_on === false ? 0 : gfSwing(ch, m); g.userData.gfCloth = null;
  if (G.info.rigid || !(amt > 0) || /^(hair|beard|face|head|eyebrows)$/.test(m.slot)) { gfClothOff(o); gfDeeper(ch, m); return; }
  const {id, I, n, dist} = G, P = G.now, hang = G.info.cloth >= .5 || G.info.slot === 'skirt', hip = ch.gfW && ch.bones.Hips ? new THREE.Vector3().setFromMatrixPosition(ch.gfW.get(ch.bones.Hips)) : new THREE.Vector3(0, 1, 0), leg = ch.bones.LeftLeg ? new THREE.Vector3().setFromMatrixPosition(ch.gfW.get(ch.bones.LeftLeg)) : new THREE.Vector3(0, .5, 0), span = Math.max(.1, hip.y - leg.y);
  const reach = gfNum(cfg, 'reach'), max = new Float32Array(n), armX = .17 * span / .42; let any = 0;
  for (let i = 0; i < n; i++) { if (id[i] !== i) continue; const y = P[i * 3 + 1], x = Math.abs(P[i * 3]); let k = gfS(.012, .06, dist[i]) * (.015 + dist[i] * .9);
    if (hang && !(x > armX * 1.6 && y > hip.y - .02)) { const f = gfS(-hip.y - .25 * span, -hip.y + .4 * span, -y); k = Math.max(k * .5, f * (.03 + .5 * Math.max(0, hip.y - y))); if (y > hip.y + .25 * span) k *= .4; }
    if (G.wy != null) k *= gfS(.02, .1, G.wy - G.G0[i * 3 + 1]); max[i] = k * amt * reach; if (max[i] < .002) max[i] = 0; else any++; }
  gfSmooth(max, 1, id, G.A, 4); if (any < 6) { gfClothOff(o); gfDeeper(ch, m); return; }
  const on = new Uint8Array(n), at = new Int32Array(n).fill(-1), list = []; for (let i = 0; i < n; i++) if (id[i] === i && max[i] > .002) on[i] = 1;
  const F = []; for (let t = 0; t < I.length; t += 3) { const a = id[I[t]], b = id[I[t + 1]], c = id[I[t + 2]]; if (a === b || b === c || a === c || !(on[a] || on[b] || on[c])) continue; [a, b, c].forEach(q => { if (at[q] < 0) { at[q] = list.length; list.push(q); } }); F.push(at[a], at[b], at[c]); }
  const np = list.length, E = new Map(), e = (a, b, o) => { const k = a < b ? a * 65536 + b : b * 65536 + a; const x = E.get(k); if (!x) E.set(k, [o]); else x.push(o); };
  for (let t = 0; t < F.length; t += 3) { e(F[t], F[t + 1], F[t + 2]); e(F[t + 1], F[t + 2], F[t]); e(F[t + 2], F[t], F[t + 1]); }
  const free = new Float32Array(np), mx = new Float32Array(np), ps = new Uint32Array(np), P0 = new Float32Array(np * 3), d0 = new Float32Array(np); list.forEach((q, k) => { ps[k] = q; mx[k] = on[q] ? max[q] : 0; free[k] = on[q] ? 1 : 0; d0[k] = dist[q]; for (let a = 0; a < 3; a++) P0[k * 3 + a] = P[q * 3 + a]; });
  const D = (a, b) => Math.hypot(P0[a * 3] - P0[b * 3], P0[a * 3 + 1] - P0[b * 3 + 1], P0[a * 3 + 2] - P0[b * 3 + 2]), Ea = [], Eb = [];
  E.forEach((op, k) => { const a = Math.floor(k / 65536), b = k % 65536; if (free[a] || free[b]) Ea.push([a, b]); if (op.length === 2 && op[0] !== op[1] && (free[op[0]] || free[op[1]])) Eb.push([op[0], op[1]]); });
  // tiers sewn on under each other (separate sheets in the file): the top edge of each stays at the one it hangs from
  const sheet = new Int32Array(np).map((_, i) => i), root = i => { while (sheet[i] !== i) i = sheet[i] = sheet[sheet[i]]; return i; }; for (let t = 0; t < F.length; t += 3) { sheet[root(F[t])] = root(F[t + 1]); sheet[root(F[t])] = root(F[t + 2]); }
  if (hang) { const top = new Map(); for (let i = 0; i < np; i++) top.set(root(i), Math.max(top.get(root(i)) || -1e9, P0[i * 3 + 1])); if (top.size > 1) { const all = gfPts(P0, .03); for (const q of gfBorder(I, id)) { const i = at[q]; if (i < 0 || !free[i] || P0[i * 3 + 1] < top.get(root(i)) - .05) continue; let b = -1, bd = 1; all(P0[i * 3], P0[i * 3 + 1], P0[i * 3 + 2], .05, (j, d) => { if (d < bd && root(j) !== root(i) && top.get(root(j)) > top.get(root(i)) + .02) { bd = d; b = j; } }); if (b >= 0) Ea.push([i, b]); } } }
  // from the pinned edge outward, so one pass carries the pull down the cloth
  const by = l => l.sort((p, q) => Math.max(P0[q[0] * 3 + 1], P0[q[1] * 3 + 1]) - Math.max(P0[p[0] * 3 + 1], P0[p[1] * 3 + 1])); by(Ea); by(Eb);
  const flat = l => Uint16Array.from(l.flat()), len = l => Float32Array.from(l.map(p => D(p[0], p[1])));
  // the legs, hips and belly it must not enter: capsules in their bones' frames, thinner where the cloth lies closer at rest
  const caps = (ch.swCols || []).filter(c => /UpLeg|Leg|Hips|Spine$/.test(c.n)), room = new Float32Array(np * caps.length), side = new Float32Array(np * caps.length * 3), hug = new Uint8Array(np * caps.length), v = new THREE.Vector3(), iv = new THREE.Matrix4();
  const thick = (c, t) => { const u = Math.max(0, Math.min(2, t * 3 - .5)), k = Math.min(1, Math.floor(u)); return c.rs[k] + (c.rs[k + 1] - c.rs[k]) * (u - k) + .008; };   // along the bone
  caps.forEach((c, j) => { iv.copy(ch.gfW.get(c.b) || c.b.matrixWorld).invert(); const ab = c.c.clone().sub(c.a), l2 = Math.max(1e-8, ab.lengthSq()); for (let i = 0; i < np; i++) { v.fromArray(P0, i * 3); const d = c3dSegDist(v, c.a, c.c), t = v.sub(c.a).dot(ab) / l2; room[i * caps.length + j] = Math.min(1, d * .97 / thick(c, t)); hug[i * caps.length + j] = /Leg/.test(c.n) && t > 0 && t < 1 && d < thick(c, t) * 2.5 ? 1 : 0; v.addScaledVector(ab, -t).normalize().transformDirection(iv).toArray(side, (i * caps.length + j) * 3); } });
  // tiers and linings: which point lies over which (they stay in that order)
  const ov = []; if (hang) { const N0 = new Float32Array(np * 3), Fi = Uint32Array.from(F), nn = gfNormals(P0, Fi, Uint32Array.from({length: np}, (_, i) => i), N0), close = gfPts(P0, .03);
    for (let i = 0; i < np; i++) { if (!free[i]) continue; const a = nn[i * 3], b = nn[i * 3 + 1], c = nn[i * 3 + 2], l = []; close(P0[i * 3], P0[i * 3 + 1], P0[i * 3 + 2], .035, (j, d) => { if (j === i || a * nn[j * 3] + b * nn[j * 3 + 1] + c * nn[j * 3 + 2] < .6) return; const x = P0[i * 3] - P0[j * 3], y = P0[i * 3 + 1] - P0[j * 3 + 1], z = P0[i * 3 + 2] - P0[j * 3 + 2], h = x * a + y * b + z * c; if (h < .0015) return; const t = Math.sqrt(Math.max(0, d - h * h)); if (t < .014 && t < h * 2.5) l.push([t, j, h]); });
      l.sort((p, q) => p[0] - q[0]); for (let k = 0; k < 2 && k < l.length; k++) ov.push(i, l[k][1], Math.min(.012, l[k][2])); } }
  // below the knee a skirt hangs from the knee, it does not go on along the lifted thigh: how far each point lies below it
  const drop = new Float32Array(np); if (hang) for (let i = 0; i < np; i++) if (free[i]) { const e = leg.y - .12 * span - P0[i * 3 + 1]; drop[i] = e > 0 ? e : 0; }
  const dn = new THREE.Vector3(0, -1, 0).applyMatrix3(new THREE.Matrix3().setFromMatrix4(o.bindMatrix.clone().invert())).normalize().toArray();
  // the inner wall of cloth modelled with a thickness: it faces the body, its side of the skirt is the opposite one
  const inn = new Uint8Array(np), NP = gfNormals(P, I, id), sk = ch.gfNowC && ch.gfNowC.surf; if (sk) for (let k = 0; k < np; k++) { const q = ps[k] * 3, h = sk.near(P[q], P[q + 1], P[q + 2], .4); if (h && (P[q] - h.x) * NP[q] + (P[q + 1] - h.y) * NP[q + 1] + (P[q + 2] - h.z) * NP[q + 2] < 0) inn[k] = 1; }
  const vs = [], vp = []; for (let i = 0; i < n; i++) if (at[id[i]] >= 0 && on[id[i]]) { vs.push(i); vp.push(at[id[i]]); }
  const st = c3dNum(cfg.stiff, .5, 0, 1), S = {stiff: st, damp: gfNum(cfg, 'damp'), weight: gfNum(cfg, 'weight'), wind: gfNum(cfg, 'wind')};
  g.userData.gfCloth = {S, np, hang, ps, mx, d0, F: Uint16Array.from(F), Ea: flat(Ea), La: len(Ea), Eb: flat(Eb), Lb: len(Eb), room, side, hug, drop, dn, deep: m.gfDeep ? Uint8Array.from(vs, i => m.gfDeep[i]) : null, inn: Uint8Array.from(vp, k => inn[k]), ov: Float32Array.from(ov), nc: caps.length, caps: caps.map(c => ({rs: [0, 1, 2, 3, 4, 5, 6, 7, 8].map(k => thick(c, k / 8)), n: c.b.name, a: c.al.toArray(), c: c.cl.toArray()})), vs: Uint32Array.from(vs), vp: Uint16Array.from(vp), n};
  o.userData.gfc = 1; gfAttr(g); }
function gfAttr(g) { const n = g.attributes.position.count, a = g.attributes.c3dX; if (!a || a.count !== n) { const b = new THREE.BufferAttribute(new Float32Array(n * 4), 4); b.setUsage(THREE.DynamicDrawUsage); for (let i = 3; i < n * 4; i += 4) b.array[i] = 1; g.setAttribute('c3dX', b); } else { for (let i = 0; i < n * 4; i++) a.array[i] = (i & 3) === 3 ? 1 : 0; a.needsUpdate = true; } }
function gfClothOff(o) { delete o.userData.gfc; const g = o.geometry; if (g.attributes.c3dX) gfAttr(g); }
/* what is drawn deeper of a piece that does not move by itself: where another layer lies over it, and the foot of a sock
   inside a shoe (a worn one or the model's own) */
function gfDeeper(ch, m) { const H = m.gfDeep, G = m.mesh.userData.c3d.gar, shoe = m.slot === 'socks' && ch.meshes.some(x => x.kind === 'part' ? x.slot === 'feet' : x.kind === 'base' && gfOwnSlot(x) === 'feet' && c3dPieceOn(ch, x.name) && !gfOwnHidden(ch, x)), wr = shoe && ch.meshes.find(x => x.kind === 'part' && x.slot === 'feet' && x.mesh.userData.c3d.gar), y = wr ? wr.mesh.userData.c3d.gar.G0.reduce((a, v, i) => i % 3 === 1 && v > a ? v : a, -1e9) + .004 : shoe && G.R.J.LeftFoot ? G.R.J.LeftFoot.y : -1e9; if (!H && !shoe) return; const g = m.mesh.geometry; gfAttr(g); const a = g.attributes.c3dX; for (let i = 0; i < G.n; i++) { const w = G.G0[i * 3 + 1] < y ? GF_UNDER.foot : H && H[i] ? H[i] === 2 ? GF_UNDER.hair : H[i] === 3 ? GF_UNDER.hem : GF_UNDER.shirt : 0; if (w) a.array[i * 4 + 3] = -w; }
  if (wr && ch.gfRoom) { const L = new THREE.Matrix3().setFromMatrix4(m.mesh.bindMatrix).invert(), v = new THREE.Vector3(), P = G.now; for (let i = 0; i < G.n; i++) { const f = a.array[i * 4 + 3] < 0 && ch.gfRoom(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], G.reg[i] & 48); if (f) v.set(f[0], f[1], f[2]).applyMatrix3(L).toArray(a.array, i * 4); } } a.needsUpdate = true; }
/* a copy of a character (each fighter): same shape data, its own moving points */
function gfOwnCloth(model) { const mine = new Map(); model.traverse(o => { const g = o.isSkinnedMesh && o.geometry; if (!g || !g.userData.gfCloth) return; let c = mine.get(g);
    if (!c) { c = new THREE.BufferGeometry(); for (const k in g.attributes) if (k !== 'c3dX') c.setAttribute(k, g.attributes[k]); c.setIndex(g.index); c.morphAttributes = g.morphAttributes; c.morphTargetsRelative = g.morphTargetsRelative; c.groups = g.groups; c.userData = g.userData; c.boundingBox = g.boundingBox; c.boundingSphere = g.boundingSphere; gfAttr(c); mine.set(g, c); }
    o.geometry = c; }); }
function gfClothSetup(root) { const out = [], by = {}; root.traverse(o => { if (o.isBone && !by[o.name]) by[o.name] = o; });
  root.traverse(o => { if (!o.isSkinnedMesh || /_ink$/.test(o.name) || !o.geometry.userData.gfCloth) return; const d = o.geometry.userData.gfCloth, np = d.np; gfAttr(o.geometry);
    out.push({o, d, x: new Float32Array(np * 3), p: new Float32Array(np * 3), T: new Float32Array(np * 3), K: new Float32Array(np * 3), TN: new Float32Array(np * 3), N: new Float32Array(np * 3), live: false, t: Math.random() * 9, caps: d.caps.map(c => ({rs: c.rs, b: by[c.n], a: new THREE.Vector3().fromArray(c.a), c: new THREE.Vector3().fromArray(c.c), A: new THREE.Vector3(), C: new THREE.Vector3()})), M: new THREE.Matrix4(), B: null, hx: null}); });
  return out; }
const GF_LOAD = {t: 0, n: 0, last: 0};   // cloth points moved per frame, all characters: many at once = fewer passes each
const gfPasses = () => GF_LOAD.last > 12000 ? 2 : GF_LOAD.last > 6000 ? 3 : 5,  GF_M = new THREE.Matrix4(), GF_M2 = new THREE.Matrix4(), GF_V = new THREE.Vector3();
/* where the body's skinning puts the cloth's points now (world) */
const GF_DROP = .8;
function gfTarget(c) { const {o, d} = c, g = o.geometry, sk = o.skeleton, nb = sk.bones.length, pa = g.attributes.position.array, na = g.attributes.normal.array, si = g.attributes.skinIndex.array, sw = g.attributes.skinWeight.array; if (!c.B || c.B.length !== nb * 12) { c.B = new Float64Array(nb * 12); }
  if (!c.used || c.usedN !== nb) { const u = new Uint8Array(nb); for (let i = 0; i < d.np; i++) for (let k = 0; k < 4; k++) if (sw[d.ps[i] * 4 + k]) u[si[d.ps[i] * 4 + k]] = 1; c.used = u; c.usedN = nb; }
  for (let j = 0; j < nb; j++) { if (!c.used[j]) continue; const e = GF_M.multiplyMatrices(sk.bones[j].matrixWorld, sk.boneInverses[j]).multiply(o.bindMatrix).elements, B = c.B, q = j * 12; B[q] = e[0]; B[q + 1] = e[4]; B[q + 2] = e[8]; B[q + 3] = e[12]; B[q + 4] = e[1]; B[q + 5] = e[5]; B[q + 6] = e[9]; B[q + 7] = e[13]; B[q + 8] = e[2]; B[q + 9] = e[6]; B[q + 10] = e[10]; B[q + 11] = e[14]; }
  const {T, TN, B} = c; for (let i = 0; i < d.np; i++) { const v = d.ps[i], x = pa[v * 3], y = pa[v * 3 + 1], z = pa[v * 3 + 2], a = na[v * 3], b = na[v * 3 + 1], f = na[v * 3 + 2]; let X = 0, Y = 0, Z = 0, U = 0, V = 0, W = 0;
    for (let k = 0; k < 4; k++) { const w = sw[v * 4 + k]; if (!w) continue; const q = si[v * 4 + k] * 12; X += w * (B[q] * x + B[q + 1] * y + B[q + 2] * z + B[q + 3]); Y += w * (B[q + 4] * x + B[q + 5] * y + B[q + 6] * z + B[q + 7]); Z += w * (B[q + 8] * x + B[q + 9] * y + B[q + 10] * z + B[q + 11]); U += w * (B[q] * a + B[q + 1] * b + B[q + 2] * f); V += w * (B[q + 4] * a + B[q + 5] * b + B[q + 6] * f); W += w * (B[q + 8] * a + B[q + 9] * b + B[q + 10] * f); }
    const l = 1 / (Math.sqrt(U * U + V * V + W * W) || 1); T[i * 3] = X; T[i * 3 + 1] = Y; T[i * 3 + 2] = Z; TN[i * 3] = U * l; TN[i * 3 + 1] = V * l; TN[i * 3 + 2] = W * l; }
  c.K.set(T); if (!d.hang) return;   // K = as skinned (what the shader starts from), T = where the cloth is drawn to
  const um = (o.parent || o).matrixWorld.elements, [a, b, f] = d.dn;
  for (let i = 0; i < d.np; i++) { const e = d.drop[i]; if (!e) continue; const v = d.ps[i]; let X = 0, Y = 0, Z = 0; for (let k = 0; k < 4; k++) { const w = sw[v * 4 + k]; if (!w) continue; const q = si[v * 4 + k] * 12; X += w * (B[q] * a + B[q + 1] * b + B[q + 2] * f); Y += w * (B[q + 4] * a + B[q + 5] * b + B[q + 6] * f); Z += w * (B[q + 8] * a + B[q + 9] * b + B[q + 10] * f); }
    const l = Math.hypot(um[4], um[5], um[6]) / (Math.sqrt(X * X + Y * Y + Z * Z) || 1), k = e * GF_DROP; T[i * 3] -= k * (um[4] + X * l); T[i * 3 + 1] -= k * (um[5] + Y * l); T[i * 3 + 2] -= k * (um[6] + Z * l); } }
/* push the cloth out of one capsule (a leg, the hips, the belly): its points, then the middles of its longer edges (a thigh
   is thinner than the space between two points of a wide skirt). room = how much of the capsule's radius counts, per point */
function gfLongEdges(La) { const l = []; for (let e = 0; e < La.length; e++) if (La[e] > .025) l.push(e); return Uint32Array.from(l); }
function gfCapPts(x, sd, hug, mx, room, nc, j, K, s, np) { const m = K.b.matrixWorld.elements, ms = 1 / (Math.hypot(m[0], m[1], m[2]) || 1); const ax = K.A.x, ay = K.A.y, az = K.A.z, bx = K.C.x - ax, by = K.C.y - ay, bz = K.C.z - az, il = 1 / (bx * bx + by * by + bz * bz || 1e-9), rs = K.rs; let rm = 0; for (let i = 0; i < 9; i++) if (rs[i] > rm) rm = rs[i]; const rr = rm * rm * s * s;
  for (let i = 0, q = 0; i < np; i++, q += 3) { if (mx[i] === 0) continue; const px = x[q] - ax, py = x[q + 1] - ay, pz = x[q + 2] - az; let t = (px * bx + py * by + pz * bz) * il; t = t < 0 ? 0 : t > 1 ? 1 : t; const ox = px - bx * t, oy = py - by * t, oz = pz - bz * t, D = ox * ox + oy * oy + oz * oz; if (D >= rr * 5 || D < 1e-12) continue;
    const u = t * 7.999, f = u | 0, c = i * nc + j, r = (rs[f] + (rs[f + 1] - rs[f]) * (u - f)) * room[c] * s; let w = 1 / r; if (D >= r * r) { if (!hug[c] || D > r * r * 5 || t <= 0 || t >= 1) continue; w = 0; }
    // which way out: its own, leaning (the deeper it is the more) to the side of the leg it lies on at rest, so the front of a skirt stays in front and two points next to each other never leave a leg on opposite sides
    const e = c * 3, sx = sd[e] * ms, sy = sd[e + 1] * ms, sz = sd[e + 2] * ms, SX = m[0] * sx + m[4] * sy + m[8] * sz, SY = m[1] * sx + m[5] * sy + m[9] * sz, SZ = m[2] * sx + m[6] * sy + m[10] * sz; if (!w && ox * SX + oy * SY + oz * SZ > -.35 * Math.sqrt(D)) continue;   // (w 0 = outside the leg, but on the wrong side of it: a fast leg went right through; back to its own side)
    const gx = SX + ox * w, gy = SY + oy * w, gz = SZ + oz * w;
    const g = gx * gx + gy * gy + gz * gz; if (g < 1e-4) continue; const k = r / Math.sqrt(g); x[q] = ax + bx * t + gx * k; x[q + 1] = ay + by * t + gy * k; x[q + 2] = az + bz * t + gz * k; } }
/* a tier stays over the one it was sewn over: ov = [upper, lower, by how much] ... N = the cloth's normals of the last frame */
function gfOrder(x, mx, N, ov, s) { for (let e = 0; e < ov.length; e += 3) { const i = ov[e], j = ov[e + 1], a = i * 3, b = j * 3, nx = N[a] + N[b], ny = N[a + 1] + N[b + 1], nz = N[a + 2] + N[b + 2], l = Math.sqrt(nx * nx + ny * ny + nz * nz); if (l < 1e-12) continue; const h = ((x[a] - x[b]) * nx + (x[a + 1] - x[b + 1]) * ny + (x[a + 2] - x[b + 2]) * nz) / l, f = Math.min(.03 * s, ov[e + 2] * s - h); if (f <= 0) continue; const ui = mx[i] > 0, uj = mx[j] > 0; if (!ui && !uj) continue; const k = f / l * (ui && uj ? .5 : 1);
    if (ui) { x[a] += nx * k; x[a + 1] += ny * k; x[a + 2] += nz * k; } if (uj) { x[b] -= nx * k; x[b + 1] -= ny * k; x[b + 2] -= nz * k; } } }
/* no thread longer than it can stretch: the last word of each step */
function gfTaut(x, mx, E, L, s) { for (let e = 0, q = 0; e < L.length; e++, q += 2) { const pa = E[q], pb = E[q + 1], fa = mx[pa] > 0, fb = mx[pb] > 0; if (!fa && !fb) continue; const a = pa * 3, b = pb * 3, dx = x[b] - x[a], dy = x[b + 1] - x[a + 1], dz = x[b + 2] - x[a + 2], r = (L[e] * 1.12 + .003) * s, l2 = dx * dx + dy * dy + dz * dz; if (l2 <= r * r) continue; const l = Math.sqrt(l2), f = (l - r) / l * (fa && fb ? .5 : 1);
    if (fa) { x[a] += dx * f; x[a + 1] += dy * f; x[a + 2] += dz * f; } if (fb) { x[b] -= dx * f; x[b + 1] -= dy * f; x[b + 2] -= dz * f; } } }
function gfCapEdges(x, mx, room, nc, j, K, s, E, L) { const ax = K.A.x, ay = K.A.y, az = K.A.z, bx = K.C.x - ax, by = K.C.y - ay, bz = K.C.z - az, il = 1 / (bx * bx + by * by + bz * bz || 1e-9), rs = K.rs; let rm = 0; for (let i = 0; i < 9; i++) if (rs[i] > rm) rm = rs[i]; const rr = rm * rm * s * s;
  for (let h = 0; h < L.length; h++) { const e = L[h] * 2, p0 = E[e], p1 = E[e + 1], a = p0 * 3, b = p1 * 3, px = (x[a] + x[b]) * .5 - ax, py = (x[a + 1] + x[b + 1]) * .5 - ay, pz = (x[a + 2] + x[b + 2]) * .5 - az; let t = (px * bx + py * by + pz * bz) * il; t = t < 0 ? 0 : t > 1 ? 1 : t; const ox = px - bx * t, oy = py - by * t, oz = pz - bz * t, D = ox * ox + oy * oy + oz * oz; if (D >= rr || D < 1e-12) continue;
    const u = t * 7.999, f = u | 0, r0 = room[p0 * nc + j], r1 = room[p1 * nc + j], r = (rs[f] + (rs[f + 1] - rs[f]) * (u - f)) * (r0 < r1 ? r0 : r1) * s; if (D >= r * r) continue; const m0 = mx[p0] > 0, m1 = mx[p1] > 0, k = (r / Math.sqrt(D) - 1) * (m0 && m1 ? 1 : 2);
    if (m0) { x[a] += ox * k; x[a + 1] += oy * k; x[a + 2] += oz * k; } if (m1) { x[b] += ox * k; x[b + 1] += oy * k; x[b + 2] += oz * k; } } }
function gfLines(x, mx, E, L, s, k, soft) { for (let e = 0, q = 0; e < L.length; e++, q += 2) { const pa = E[q], pb = E[q + 1], fa = mx[pa] > 0, fb = mx[pb] > 0; if (!fa && !fb) continue; const a = pa * 3, b = pb * 3, dx = x[b] - x[a], dy = x[b + 1] - x[a + 1], dz = x[b + 2] - x[a + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9, r = L[e] * s, f = (l - r) / l * (l < r ? soft : k) * (fa && fb ? .5 : 1), X = dx * f, Y = dy * f, Z = dz * f;
    if (fa) { x[a] += X; x[a + 1] += Y; x[a + 2] += Z; } if (fb) { x[b] -= X; x[b + 1] -= Y; x[b + 2] -= Z; } } }
function gfClothStep(c, dt, s, kick) { const {d, x, p, T, TN, caps} = c, np = d.np, S = d.S, mx = d.mx, keep = 1 - (.02 + .14 * S.damp), pull = .004 + .1 * S.stiff * S.stiff, gy = -9.8 * .55 * S.weight * s * dt * dt, vmax = .09 * s; c.t += dt; const wi = S.wind ? S.wind * 5 * s * dt * dt : 0;
  for (let i = 0; i < np * 3; i += 3) { const m = mx[i / 3]; if (!m) { x[i] = p[i] = T[i]; x[i + 1] = p[i + 1] = T[i + 1]; x[i + 2] = p[i + 2] = T[i + 2]; continue; }
    let vx = (x[i] - p[i]) * keep, vy = (x[i + 1] - p[i + 1]) * keep, vz = (x[i + 2] - p[i + 2]) * keep; const v = Math.sqrt(vx * vx + vy * vy + vz * vz); if (v > vmax) { const k = vmax / v; vx *= k; vy *= k; vz *= k; }
    p[i] = x[i]; p[i + 1] = x[i + 1]; p[i + 2] = x[i + 2]; x[i] += vx + (T[i] - x[i]) * pull; x[i + 1] += vy + gy + (T[i + 1] - x[i + 1]) * pull; x[i + 2] += vz + (T[i + 2] - x[i + 2]) * pull;
    if (kick) { x[i] += kick.x * s * dt; x[i + 1] += kick.y * s * dt; x[i + 2] += kick.z * s * dt; }
    if (wi) { const a = c.t * 1.7 + T[i] / s * 2 + T[i + 2] / s * 3, w = wi * (.6 + .4 * Math.sin(a) + .3 * Math.sin(a * 2.7 + 1)); x[i] += w * .8; x[i + 2] += w * .6 * Math.sin(a * .6); } }
  caps.forEach(k => { if (k.b) { k.A.copy(k.a).applyMatrix4(k.b.matrixWorld); k.C.copy(k.c).applyMatrix4(k.b.matrixWorld); } });
  const um = c.o.parent ? c.o.parent.matrixWorld.elements : c.o.matrixWorld.elements, ul = Math.hypot(um[4], um[5], um[6]) || 1, ux = um[4] / ul, uy = um[5] / ul, uz = um[6] / ul;   // the character's own up (it may stand anywhere on the planet)
  const KN = caps.filter(k => k.b && /UpLeg/.test(k.b.name)), IT = gfPasses(); for (let it = 0; it < IT; it++) { gfLines(x, mx, d.Ea, d.La, s, .95, .55); if (it % 2 === 0) gfLines(x, mx, d.Eb, d.Lb, s, .12 + .5 * S.stiff, .12 + .5 * S.stiff);
    if (it !== 1 && it !== IT - 1) continue;
    for (let i = 0, q = 0; i < np; i++, q += 3) { const m = mx[i] * s; if (!m) continue; let ex = x[q] - T[q], ey = x[q + 1] - T[q + 1], ez = x[q + 2] - T[q + 2]; const b = ex * TN[q] + ey * TN[q + 1] + ez * TN[q + 2], lim = -Math.max(.002, d.d0[i] * .8) * s; if (b < lim) { const f = lim - b; ex += TN[q] * f; ey += TN[q + 1] * f; ez += TN[q + 2] * f; }
      if (d.hang) { const h = ex * ux + ey * uy + ez * uz - m * .12; if (h > 0) { ex -= ux * h; ey -= uy * h; ez -= uz * h; } }   // thrown up by a fast knee: little further than the knee took it
      if (d.hang) for (let j = 0; j < KN.length; j++) { const k = KN[j], r = k.rs[8] * s, D = Math.hypot(T[q] - k.C.x, T[q + 1] - k.C.y, T[q + 2] - k.C.z); if (D > r * 2.2) continue; const lim = .008 * s + m * Math.max(0, D / r - 1.1) / 1.1, h = ex * ux + ey * uy + ez * uz + lim; if (h < 0) { ex -= ux * h; ey -= uy * h; ez -= uz * h; } }   // what lies on a bent knee rests there: it may swing, not fall through
      const l = Math.sqrt(ex * ex + ey * ey + ez * ez); if (l > m) { const k = m / l; ex *= k; ey *= k; ez *= k; } x[q] = T[q] + ex; x[q + 1] = T[q + 1] + ey; x[q + 2] = T[q + 2] + ez; }
    for (let j = 0; j < caps.length; j++) if (caps[j].b) { gfCapPts(x, d.side, d.hug, mx, d.room, d.nc, j, caps[j], s, np); gfCapEdges(x, mx, d.room, d.nc, j, caps[j], s, d.Ea, d.El || (d.El = gfLongEdges(d.La))); } }
  for (let k = 0; k < 4; k++) { if (d.ov.length && k) gfOrder(x, mx, c.N, d.ov, s); gfTaut(x, mx, d.Ea, d.La, s);
    if (k === 1 || k === 2) for (let j = 0; j < caps.length; j++) if (caps[j].b) { gfCapPts(x, d.side, d.hug, mx, d.room, d.nc, j, caps[j], s, np); gfCapEdges(x, mx, d.room, d.nc, j, caps[j], s, d.Ea, d.El); } } }
function gfClothOut(c) { const {o, d, x, K: T, N} = c, g = o.geometry, A = g.attributes.c3dX, a4 = A.array, F = d.F, e = GF_M.copy(o.matrixWorld).invert().elements; N.fill(0);
  for (let t = 0; t < F.length; t += 3) { const a = F[t] * 3, b = F[t + 1] * 3, k = F[t + 2] * 3, ux = x[b] - x[a], uy = x[b + 1] - x[a + 1], uz = x[b + 2] - x[a + 2], vx = x[k] - x[a], vy = x[k + 1] - x[a + 1], vz = x[k + 2] - x[a + 2], X = uy * vz - uz * vy, Y = uz * vx - ux * vz, Z = ux * vy - uy * vx; N[a] += X; N[a + 1] += Y; N[a + 2] += Z; N[b] += X; N[b + 1] += Y; N[b + 2] += Z; N[k] += X; N[k + 1] += Y; N[k + 2] += Z; }
  for (let i = 0; i < d.vs.length; i++) { const v = d.vs[i] * 4, q = d.vp[i] * 3, dx = x[q] - T[q], dy = x[q + 1] - T[q + 1], dz = x[q + 2] - T[q + 2]; a4[v] = e[0] * dx + e[4] * dy + e[8] * dz; a4[v + 1] = e[1] * dx + e[5] * dy + e[9] * dz; a4[v + 2] = e[2] * dx + e[6] * dy + e[10] * dz;
    const X = N[q], Y = N[q + 1], Z = N[q + 2], a = e[0] * X + e[4] * Y + e[8] * Z, b = e[1] * X + e[5] * Y + e[9] * Z, f = e[2] * X + e[6] * Y + e[10] * Z, l = 1 / (Math.abs(a) + Math.abs(b) + Math.abs(f) || 1); let u = a * l, w = b * l; if (f < 0) { const t = u; u = (1 - Math.abs(w)) * (t >= 0 ? 1 : -1); w = (1 - Math.abs(t)) * (w >= 0 ? 1 : -1); }
    a4[v + 3] = 2 + Math.round((u * .5 + .5) * GF_OCT) + 2048 * Math.round((w * .5 + .5) * GF_OCT); if (d.inn && d.inn[i]) a4[v + 3] += 4194304; if (d.deep && d.deep[i]) a4[v + 3] = -100 - a4[v + 3]; }
  A.needsUpdate = true; }
/* every frame, after the clip and the flesh. on = false: the cloth lies as the body's skinning puts it */
function gfClothTick(st, dt, on, follow, kick) { const L = st.cloth; if (!L || !L.length) return; if (on === false) { L.forEach(c => { if (c.live) { gfAttr(c.o.geometry); c.live = false; } }); st.crm = null; return; }
  st.cacc = Math.min((st.cacc || 0) + Math.max(0, dt), 4 / 60); const steps = Math.floor(st.cacc * 60 + 1e-6); st.cacc -= steps / 60; if (!steps) return; const t0 = performance.now(); if (t0 - GF_LOAD.t > 9) { GF_LOAD.last = GF_LOAD.n; GF_LOAD.n = 0; GF_LOAD.t = t0; } L.forEach(c => { if (c.o.visible) GF_LOAD.n += c.d.np * steps; }); st.root.updateMatrixWorld(true); const s = c3dMatScale(st.root.matrixWorld), f = follow || 0, mv = f > 0 && st.crm ? GF_M2.copy(st.crm).invert().premultiply(st.root.matrixWorld).clone() : null; st.crm = (st.crm || new THREE.Matrix4()).copy(st.root.matrixWorld);
  L.forEach(c => { if (!c.o.visible) { c.live = false; return; } const {x, p, T} = c, n3 = x.length; if (c.live) c.T0 = (c.T0 || new Float32Array(n3)); if (c.live) c.T0.set(T); gfTarget(c);
    let far = !c.live; if (c.live) { let m = 0; for (let i = 0; i < n3; i += 33) m = Math.max(m, Math.abs(T[i] - c.T0[i]) + (i + 2 < n3 ? Math.abs(T[i + 2] - c.T0[i + 2]) : 0)); if (m > s * .8 * steps) far = true; }
    if (far) { x.set(T); p.set(T); c.live = true; } else if (mv) { const e = mv.elements; for (const A of [x, p]) for (let i = 0; i < n3; i += 3) { const a = A[i], b = A[i + 1], k = A[i + 2]; A[i] += (e[0] * a + e[4] * b + e[8] * k + e[12] - a) * f; A[i + 1] += (e[1] * a + e[5] * b + e[9] * k + e[13] - b) * f; A[i + 2] += (e[2] * a + e[6] * b + e[10] * k + e[14] - k) * f; } }
    const T1 = steps > 1 && !far ? T.slice() : null; for (let k = 1; k <= steps; k++) { if (T1) { const u = k / steps; for (let i = 0; i < n3; i++) T[i] = c.T0[i] + (T1[i] - c.T0[i]) * u; } gfClothStep(c, 1 / 60, s, k === 1 ? kick : null); } gfClothOut(c); }); }

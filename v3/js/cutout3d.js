'use strict';
/* Model cutouts (V3, Daniel 2026-12-27): "draw along a model's surface and isolate a specific part of any model and make
   it a reusable asset ... I want the arm from a model that I think would be great on another, then I'll simply go and
   draw a loop that isolates that part, and that part should then become its own asset that can be reused on other models".
   Page = v3/tools/assetstudio3d.html + v3/js/assetstudio.js (Asset Studio 3D). This file is the engine (prefix ct):
   1. ctSurface: the model's skin as one welded surface at rest (points at one spot = one node, so a loop runs over
      UV / material seams and over a body made of several pieces).
   2. ctPath: the shortest way between two nodes ALONG the surface (A*, edges of the mesh): a drawn line hugs the skin.
   3. ctRegions: the triangles split by the closed loops (flood fill that never crosses a loop edge). Pieces the loop
      does not cross (a sleeve, nails, an eye) go with the side they lie on (ctIslandVote).
   4. ctExtract: the part as its own asset scene: the model's whole skeleton (rest) + the part's triangles, skinned with
      the model's own weights (painted ones included: the source is read with its .rig.json), at rest in world space.
      Saved as characters/bases/cutouts/<Name>.glb (scene extras pb_cutout: the seam loops, the bones it covers).
   5. ctGraft: an asset on another model: every point follows its bones from the source skeleton to the target's
      (joint to joint, bone direction turned onto the target's, length fitted), the target's own part is cut away along
      the same loop found on the target, the seam is snapped onto the target's cut edge and zipped shut, and the points
      near it blend into the target's skin weights, so the join bends with the body. ctGraftApply puts the result on any
      parse of the target file: the target's meshes keep every point (only triangles go), so its .rig.json (painted
      weights) still fits it; the part is a new skinned mesh on the target's own bones. The rig is never changed.
   Needs three.js r128, retarget.js (rtCanon) and rigfit.js (rfBoneMap, rfTail, rfMirrorName, RF_PARENT). */
const CT_FORMAT = 'pb_cutout', CT_VERSION = 1, CT_BODY_FORMAT = 'pb_cutout_body';
const CT_DIR = 'bases/cutouts', CT_BODY_DIR = 'bases/cutout_bases';
const CT_WELD = 1e4;   // points closer than 0.1 mm are one node

/* ---------------------------------------------------------------- the surface at rest */
/* world rest positions of a mesh (skinned on the CPU at the skeleton's current = rest pose) */
function ctRestPos(o) { const P = o.geometry.attributes.position, n = P.count, out = new Float32Array(n * 3), v = new THREE.Vector3(), sk = o.isSkinnedMesh && o.geometry.attributes.skinIndex;
  for (let i = 0; i < n; i++) { v.fromBufferAttribute(P, i); if (sk) o.boneTransform(i, v); v.applyMatrix4(o.matrixWorld); out[i * 3] = v.x; out[i * 3 + 1] = v.y; out[i * 3 + 2] = v.z; }
  return out; }
function ctRestNor(o) { const N = o.geometry.attributes.normal, n = o.geometry.attributes.position.count, out = new Float32Array(n * 3), v = new THREE.Vector3(), M = new THREE.Matrix3().getNormalMatrix(o.matrixWorld);
  for (let i = 0; i < n; i++) { if (N) v.fromBufferAttribute(N, i).applyMatrix3(M).normalize(); else v.set(0, 1, 0); out[i * 3] = v.x; out[i * 3 + 1] = v.y; out[i * 3 + 2] = v.z; }
  return out; }
function ctIndex(g) { return g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({length: g.attributes.position.count}, (_, i) => i); }
/* list = [THREE.Mesh]. Returns the welded surface: nodes (np: rest positions), triangles (tn: 3 nodes each, tm: mesh,
   tl: the triangle's number in its mesh), neighbours (nbS / nbL), triangle neighbours across each edge (tnb), islands */
function ctSurface(list) { const S = {meshes: [], K: 0}; let off = 0;
  list.forEach(o => { o.updateMatrixWorld(true); const n = o.geometry.attributes.position.count; S.meshes.push({o, n, off, P: ctRestPos(o), N: ctRestNor(o), I: ctIndex(o.geometry)}); off += n; });
  const wOf = new Int32Array(off), key = new Map(); let K = 0;
  S.meshes.forEach(M => { for (let i = 0; i < M.n; i++) { const k = Math.round(M.P[i * 3] * CT_WELD) + ',' + Math.round(M.P[i * 3 + 1] * CT_WELD) + ',' + Math.round(M.P[i * 3 + 2] * CT_WELD);
      let id = key.get(k); if (id === undefined) { id = K++; key.set(k, id); } wOf[M.off + i] = id; } });
  S.K = K; S.wOf = wOf; S.np = new Float32Array(K * 3); S.nn = new Float32Array(K * 3); S.rep = new Int32Array(K).fill(-1);
  S.meshes.forEach((M, mi) => { for (let i = 0; i < M.n; i++) { const w = wOf[M.off + i]; if (S.rep[w] < 0) { S.rep[w] = M.off + i; for (let c = 0; c < 3; c++) S.np[w * 3 + c] = M.P[i * 3 + c]; }
      for (let c = 0; c < 3; c++) S.nn[w * 3 + c] += M.N[i * 3 + c]; } });
  for (let w = 0; w < K; w++) { const x = S.nn[w * 3], y = S.nn[w * 3 + 1], z = S.nn[w * 3 + 2], l = Math.hypot(x, y, z) || 1; S.nn[w * 3] = x / l; S.nn[w * 3 + 1] = y / l; S.nn[w * 3 + 2] = z / l; }
  let nt = 0; S.meshes.forEach(M => { M.t0 = nt; nt += M.I.length / 3 | 0; }); S.nt = nt;
  const tn = new Int32Array(nt * 3), tm = new Uint16Array(nt), tl = new Int32Array(nt);
  S.meshes.forEach((M, mi) => { const T = M.I.length / 3 | 0; for (let t = 0; t < T; t++) { const g = M.t0 + t; for (let c = 0; c < 3; c++) tn[g * 3 + c] = wOf[M.off + M.I[t * 3 + c]]; tm[g] = mi; tl[g] = t; } });
  S.tn = tn; S.tm = tm; S.tl = tl;
  // node neighbours (CSR) + triangle neighbours across each edge
  const deg = new Int32Array(K + 1), E = new Map(), tnb = new Int32Array(nt * 3).fill(-1);
  for (let t = 0; t < nt; t++) for (let c = 0; c < 3; c++) { const a = tn[t * 3 + c], b = tn[t * 3 + (c + 1) % 3]; if (a === b) continue; const k = ctEdge(a, b, K), f = E.get(k);
    if (f === undefined) { E.set(k, t * 3 + c); deg[a]++; deg[b]++; } else if (f >= 0) { tnb[t * 3 + c] = f / 3 | 0; if (tnb[f] < 0) tnb[f] = t; } }
  const S0 = new Int32Array(K + 1); for (let i = 0; i < K; i++) S0[i + 1] = S0[i] + deg[i]; const L = new Int32Array(S0[K]), fill = S0.slice(0, K);
  E.forEach((v, k) => { const a = Math.floor(k / K), b = k - a * K; L[fill[a]++] = b; L[fill[b]++] = a; });
  S.nbS = S0; S.nbL = L; S.tnb = tnb;
  // islands (pieces not joined to each other)
  const isl = new Int32Array(K).fill(-1), st = []; let ni = 0;
  for (let s = 0; s < K; s++) { if (isl[s] >= 0) continue; isl[s] = ni; st.push(s); while (st.length) { const a = st.pop(); for (let q = S0[a]; q < S0[a + 1]; q++) { const b = L[q]; if (isl[b] < 0) { isl[b] = ni; st.push(b); } } } ni++; }
  S.isl = isl; S.nIsl = ni; S.grid = null;
  return S; }
const ctEdge = (a, b, K) => a < b ? a * K + b : b * K + a;
/* nearest node to (x, y, z), optionally only nodes where ok(node) */
function ctGrid(S) { if (S.grid) return S.grid; let x0 = 1e9, x1 = -1e9; for (let i = 0; i < S.K; i++) { x0 = Math.min(x0, S.np[i * 3 + 1]); x1 = Math.max(x1, S.np[i * 3 + 1]); }
  const c = Math.max(.004, (x1 - x0) / 120), G = new Map(); for (let i = 0; i < S.K; i++) { const k = ctCell(S.np[i * 3], S.np[i * 3 + 1], S.np[i * 3 + 2], c); let a = G.get(k); if (!a) G.set(k, a = []); a.push(i); }
  return S.grid = {c, G}; }
const ctCell = (x, y, z, c) => Math.floor(x / c) + ',' + Math.floor(y / c) + ',' + Math.floor(z / c);
function ctNearest(S, x, y, z, ok) { const {c, G} = ctGrid(S), cx = Math.floor(x / c), cy = Math.floor(y / c), cz = Math.floor(z / c); let best = -1, bd = Infinity;
  for (let r = 0; r < 60; r++) { for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) for (let k = -r; k <= r; k++) { if (Math.max(Math.abs(i), Math.abs(j), Math.abs(k)) !== r) continue;
        const a = G.get((cx + i) + ',' + (cy + j) + ',' + (cz + k)); if (!a) continue;
        for (const n of a) { if (ok && !ok(n)) continue; const d = (S.np[n * 3] - x) ** 2 + (S.np[n * 3 + 1] - y) ** 2 + (S.np[n * 3 + 2] - z) ** 2; if (d < bd) { bd = d; best = n; } } }
    if (best >= 0 && Math.sqrt(bd) < r * c) break; }
  return best; }

/* ---------------------------------------------------------------- the shortest way along the surface (A*) */
function ctPath(S, a, b, pen) { if (a === b) return [a]; if (S.isl[a] !== S.isl[b]) return null;
  if (!S.ds) { S.ds = new Float64Array(S.K).fill(Infinity); S.from = new Int32Array(S.K).fill(-1); S.done = new Uint8Array(S.K); }
  const D = S.ds, F = S.from, Dn = S.done, P = S.np, touched = [a], bx = P[b * 3], by = P[b * 3 + 1], bz = P[b * 3 + 2];
  const h = n => Math.hypot(P[n * 3] - bx, P[n * 3 + 1] - by, P[n * 3 + 2] - bz), heap = [[h(a), a]];
  const push = e => { heap.push(e); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  D[a] = 0; let found = false;
  while (heap.length) { const [, u] = pop(); if (Dn[u]) continue; Dn[u] = 1; if (u === b) { found = true; break; }
    for (let q = S.nbS[u]; q < S.nbS[u + 1]; q++) { const v = S.nbL[q]; if (Dn[v]) continue; const d = D[u] + Math.hypot(P[u * 3] - P[v * 3], P[u * 3 + 1] - P[v * 3 + 1], P[u * 3 + 2] - P[v * 3 + 2]) * (pen ? pen(v) : 1);
      if (d < D[v]) { if (D[v] === Infinity) touched.push(v); D[v] = d; F[v] = u; push([d + h(v), v]); } } }
  let out = null; if (found) { out = []; for (let n = b; n !== -1; n = n === a ? -1 : F[n]) out.push(n); out.reverse(); }
  touched.forEach(n => { D[n] = Infinity; F[n] = -1; Dn[n] = 0; }); return out; }

/* a closed loop without the bits that double back (a -> b -> a) or circle round on themselves: each node once */
function ctSimplify(L0) { let L = L0.slice(); if (L.length > 1 && L[0] === L[L.length - 1]) L.pop();
  for (let guard = 0; guard < 10000; guard++) { const seen = new Map(); let hit = null;
    for (let k = 0; k < L.length; k++) { const j = seen.get(L[k]); if (j !== undefined) { hit = [j, k]; break; } seen.set(L[k], k); }
    if (!hit) break; const [a, b] = hit, inner = L.slice(a, b), outer = L.slice(b).concat(L.slice(0, a));   // the node at a == the node at b: keep the longer way round
    L = inner.length >= outer.length ? inner : outer; }
  return L; }
/* ---------------------------------------------------------------- split by the loops */
/* loops = [[node, node, ...] closed]. Returns {reg (per triangle), n, area, touch (region borders a loop), cut (Set)} */
function ctCutEdges(S, loops) { const cut = new Set(); loops.forEach(L => { for (let i = 0; i < L.length; i++) { const a = L[i], b = L[(i + 1) % L.length]; if (a !== b) cut.add(ctEdge(a, b, S.K)); } }); return cut; }
function ctRegions(S, loops) { const cut = ctCutEdges(S, loops), nt = S.nt, reg = new Int32Array(nt).fill(-1), area = [], touch = [], isl = [], st = []; let n = 0;
  for (let s = 0; s < nt; s++) { if (reg[s] >= 0) continue; reg[s] = n; st.push(s); let A = 0, T = 0;
    while (st.length) { const t = st.pop(); A += ctTriArea(S, t);
      for (let c = 0; c < 3; c++) { const a = S.tn[t * 3 + c], b = S.tn[t * 3 + (c + 1) % 3], u = S.tnb[t * 3 + c], k = ctEdge(a, b, S.K);
        if (cut.has(k)) { T = 1; continue; } if (u >= 0 && reg[u] < 0) { reg[u] = n; st.push(u); } }
      // a triangle can also meet its neighbour across an edge only the neighbour lists (non-manifold): look both ways
    }
    area.push(A); touch.push(T); isl.push(S.isl[S.tn[s * 3]]); n++; }
  // edges listed on one side only (a fan of 3+ triangles on one edge): join regions that share a non-cut edge
  const own = new Map(), par = Array.from({length: n}, (_, i) => i), root = x => { while (par[x] !== x) x = par[x] = par[par[x]]; return x; };
  for (let t = 0; t < nt; t++) for (let c = 0; c < 3; c++) { const a = S.tn[t * 3 + c], b = S.tn[t * 3 + (c + 1) % 3]; if (a === b) continue; const k = ctEdge(a, b, S.K); if (cut.has(k)) continue;
    const r = own.get(k); if (r === undefined) own.set(k, reg[t]); else if (root(r) !== root(reg[t])) par[root(r)] = root(reg[t]); }
  const re = new Map(), A2 = [], T2 = [], I2 = []; for (let r = 0; r < n; r++) { const q = root(r); if (!re.has(q)) { re.set(q, A2.length); A2.push(0); T2.push(0); I2.push(isl[q]); } const j = re.get(q); A2[j] += area[r]; T2[j] = T2[j] || touch[r]; }
  for (let t = 0; t < nt; t++) reg[t] = re.get(root(reg[t]));
  return {reg, n: A2.length, area: A2, touch: T2, isl: I2, cut}; }
function ctTriArea(S, t) { const P = S.np, a = S.tn[t * 3] * 3, b = S.tn[t * 3 + 1] * 3, c = S.tn[t * 3 + 2] * 3;
  const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
  return .5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx); }
/* regions the loops do not touch (pieces of their own: sleeves, nails, eyes, a strap) go with the cut region they lie
   closest to: returns per region the cut region it follows (itself for a cut region; -1 when nothing was cut) */
function ctIslandVote(S, R) { const follow = new Int32Array(R.n).fill(-1), nodeReg = new Int32Array(S.K).fill(-1);
  for (let t = 0; t < S.nt; t++) { const r = R.reg[t]; if (!R.touch[r]) continue; for (let c = 0; c < 3; c++) { const v = S.tn[t * 3 + c]; if (nodeReg[v] < 0) nodeReg[v] = r; } }
  for (const k of R.cut) { const a = Math.floor(k / S.K); nodeReg[a] = -2; nodeReg[k - a * S.K] = -2; }   // loop nodes sit on both sides: no vote
  const any = nodeReg.some(r => r >= 0); for (let r = 0; r < R.n; r++) if (R.touch[r]) follow[r] = r; if (!any) return follow;
  const pts = Array.from({length: R.n}, () => []);   // up to 40 sample points per piece
  for (let t = 0; t < S.nt; t++) { const r = R.reg[t]; if (R.touch[r] || pts[r].length >= 40 || (pts[r].length && t % 7)) continue; pts[r].push(S.tn[t * 3]); }
  for (let r = 0; r < R.n; r++) { if (R.touch[r]) continue; const vote = new Map();
    pts[r].forEach(v => { const n = ctNearest(S, S.np[v * 3], S.np[v * 3 + 1], S.np[v * 3 + 2], x => nodeReg[x] >= 0); if (n >= 0) vote.set(nodeReg[n], (vote.get(nodeReg[n]) || 0) + 1); });
    let best = -1, bv = 0; vote.forEach((c, q) => { if (c > bv) { bv = c; best = q; } }); follow[r] = best; }
  return follow; }

/* ---------------------------------------------------------------- weights + bones of a part */
function ctComp(A, i, k) { const v = k === 0 ? A.getX(i) : k === 1 ? A.getY(i) : k === 2 ? A.getZ(i) : A.getW(i), a = A.array;   // r128 hands normalized integers back raw
  return A.normalized && !(a instanceof Float32Array) ? v / (a instanceof Uint8Array ? 255 : a instanceof Uint16Array ? 65535 : a instanceof Int8Array ? 127 : a instanceof Int16Array ? 32767 : 1) : v; }
/* per bone (by object): weight mass inside the part and in all */
function ctBoneMass(S, inPart) { const In = new Map(), All = new Map();
  S.meshes.forEach((M, mi) => { const o = M.o; if (!o.isSkinnedMesh) return; const I = o.geometry.attributes.skinIndex, W = o.geometry.attributes.skinWeight, B = o.skeleton.bones, seen = new Uint8Array(M.n);
    for (let t = 0; t < M.I.length / 3; t++) { const g = M.t0 + t, part = inPart[g]; for (let c = 0; c < 3; c++) { const i = M.I[t * 3 + c]; if (seen[i] & (part ? 2 : 1)) continue; seen[i] |= part ? 2 : 1;
        for (let k = 0; k < 4; k++) { const w = ctComp(W, i, k); if (!(w > 0)) continue; const b = B[ctComp(I, i, k)]; if (!b) continue; All.set(b, (All.get(b) || 0) + w); if (part) In.set(b, (In.get(b) || 0) + w); } } } });
  return {In, All}; }
/* the bones a part is made of (most of their skin is inside it) and its root (the one hanging from a bone outside) */
function ctPartBones(S, inPart) { const {In, All} = ctBoneMass(S, inPart), list = [];
  In.forEach((w, b) => { if (w / (All.get(b) || 1) > .5 && w > 1e-3) list.push(b); });
  const set = new Set(list); let root = null, rw = -1; list.forEach(b => { if (!set.has(b.parent) && In.get(b) > rw) { rw = In.get(b); root = b; } });
  return {bones: list, root}; }

/* ---------------------------------------------------------------- the part as an asset */
/* a copy of every bone of the model (rest, world space under one root) */
function ctCloneSkeleton(scene) { scene.updateMatrixWorld(true); const map = new Map(), tops = [];
  scene.traverse(o => { if (!o.isBone) return; const b = new THREE.Bone(); b.name = o.name; if (o.userData.srcName) b.userData.srcName = o.userData.srcName; map.set(o, b); });
  map.forEach((b, o) => { if (o.parent && map.has(o.parent)) { map.get(o.parent).add(b); b.position.copy(o.position); b.quaternion.copy(o.quaternion); b.scale.copy(o.scale); }
    else { o.matrixWorld.decompose(b.position, b.quaternion, b.scale); tops.push(b); } });
  return {map, tops}; }
/* inPart = per triangle of S. Returns a THREE.Scene: the skeleton + one SkinnedMesh per source mesh the part has
   triangles of (at rest in world space, bound with an identity bind matrix), scene.userData.pb_cutout = meta */
function ctExtract(S, inPart, loops, meta) { const scene = new THREE.Scene(), sk = ctCloneSkeleton(S.meshes[0].o.parent ? ctTop(S.meshes[0].o) : S.meshes[0].o);
  sk.tops.forEach(b => scene.add(b)); scene.updateMatrixWorld(true); const out = [];
  S.meshes.forEach((M, mi) => { const T = M.I.length / 3 | 0, keep = []; for (let t = 0; t < T; t++) if (inPart[M.t0 + t]) keep.push(t); if (!keep.length) return;
    const o = M.o, g = o.geometry, re = new Int32Array(M.n).fill(-1), list = []; keep.forEach(t => { for (let c = 0; c < 3; c++) { const i = M.I[t * 3 + c]; if (re[i] < 0) { re[i] = list.length; list.push(i); } } });
    const n = list.length, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), idx = new Uint32Array(keep.length * 3);
    list.forEach((i, j) => { for (let c = 0; c < 3; c++) { pos[j * 3 + c] = M.P[i * 3 + c]; nor[j * 3 + c] = M.N[i * 3 + c]; } });
    keep.forEach((t, q) => { for (let c = 0; c < 3; c++) idx[q * 3 + c] = re[M.I[t * 3 + c]]; });
    const ng = new THREE.BufferGeometry(); ng.setAttribute('position', new THREE.BufferAttribute(pos, 3)); ng.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); ng.setIndex(new THREE.BufferAttribute(idx, 1));
    ['uv', 'uv2', 'color'].forEach(k => { const A = g.attributes[k]; if (!A) return; const s = A.itemSize, arr = new Float32Array(n * s); list.forEach((i, j) => { for (let c = 0; c < s; c++) arr[j * s + c] = ctComp(A, i, c); }); ng.setAttribute(k, new THREE.BufferAttribute(arr, s)); });
    const bones = [...sk.map.values()], bix = new Map(bones.map((c, i) => [c, i])), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);   // every bone is a joint of the skin (else the loader reads the unused ones back as plain nodes)
    const bOf = b => { const c = sk.map.get(b) || sk.map.get(ctNearBone(b, sk.map)); if (!bix.has(c)) { bix.set(c, bones.length); bones.push(c); } return bix.get(c); };
    list.forEach((i, j) => { if (o.isSkinnedMesh) { const I = g.attributes.skinIndex, W = g.attributes.skinWeight; let t = 0; for (let k = 0; k < 4; k++) { const w = ctComp(W, i, k); if (w > 0) { si[j * 4 + k] = bOf(o.skeleton.bones[ctComp(I, i, k)]); sw[j * 4 + k] = w; t += w; } } if (t > 0) for (let k = 0; k < 4; k++) sw[j * 4 + k] /= t; else { si[j * 4] = bOf(ctHostBone(o)); sw[j * 4] = 1; } }
      else { si[j * 4] = bOf(ctHostBone(o)); sw[j * 4] = 1; } });   // a rigid piece follows the bone it hangs from
    ng.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); ng.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    const mat = ctMat(o.material), m = new THREE.SkinnedMesh(ng, mat); m.name = 'Cutout_' + (o.name || 'mesh' + mi).replace(/[^\w\-]/g, '_'); m.frustumCulled = false; scene.add(m); m.updateMatrixWorld(true);
    m.bind(new THREE.Skeleton(bones), new THREE.Matrix4()); out.push(m); });
  const bl = ctBoundaryLoops(S, inPart), seams = (bl.length ? bl : loops).map(L => { const a = []; L.forEach(v => { for (let c = 0; c < 3; c++) a.push(+S.np[v * 3 + c].toFixed(6)); }); return a; });
  scene.userData.pb_cutout = Object.assign({format: CT_FORMAT, version: CT_VERSION, seams}, meta || {});
  return {scene, meshes: out}; }
/* the part's real edge: the loops of edges between a part triangle and a skin triangle left behind (= the drawn loops,
   or where the eraser moved them). Loops much shorter than the longest (a small hole rubbed out inside the part) are
   not seams. Open borders of the mesh (a sleeve's hem, nails) are not cut, so not seams either */
function ctBoundaryLoops(S, inPart) { const nx = new Map();
  for (let t = 0; t < S.nt; t++) { if (!inPart[t]) continue; for (let c = 0; c < 3; c++) { const nb = S.tnb[t * 3 + c]; if (nb < 0 || inPart[nb]) continue;
      const a = S.tn[t * 3 + c], b = S.tn[t * 3 + (c + 1) % 3]; if (a === b) continue; let l = nx.get(a); if (!l) nx.set(a, l = []); l.push(b); } }
  const out = [], P = S.np, len = L => { let d = 0; for (let i = 0; i < L.length; i++) { const a = L[i] * 3, b = L[(i + 1) % L.length] * 3; d += Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]); } return d; };
  for (const st of nx.keys()) { while ((nx.get(st) || []).length) { const L = [st]; let v = st;
      for (let g = 0; g < 1e6; g++) { const l = nx.get(v); if (!l || !l.length) break; const w = l.pop(); if (w === st) break; L.push(w); v = w; }
      const L2 = ctSimplify(L); if (L2.length >= 3) out.push(L2); } }
  const ls = out.map(len), mx = Math.max(0, ...ls); return out.filter((L, i) => ls[i] >= mx * .25); }
function ctTop(o) { let x = o; while (x.parent) x = x.parent; return x; }
function ctHostBone(o) { let x = o.parent; while (x && !x.isBone) x = x.parent; if (x) return x; let b = null; ctTop(o).traverse(q => { if (!b && q.isBone) b = q; }); return b; }
function ctNearBone(b, map) { let x = b; while (x && !map.has(x)) x = x.parent; return x || map.keys().next().value; }
/* a plain copy of a mesh's material that the exporter writes as it is (texture, colour, cut-out alpha, both sides) */
const ctMat0 = m0 => Array.isArray(m0) ? m0[0] : m0;
function ctMat(m0) { const m = Array.isArray(m0) ? m0[0] : m0; if (!m) return new THREE.MeshStandardMaterial({color: 0xcccccc});
  const c = m.isMeshStandardMaterial ? m.clone() : new THREE.MeshStandardMaterial({map: m.map || null, color: m.color ? m.color.clone() : 0xffffff, transparent: !!m.transparent, alphaTest: m.alphaTest || 0, side: m.side});
  c.skinning = true; c.morphTargets = false; c.morphNormals = false; c.needsUpdate = true; return c; }
/* the pb_cutout meta of a parsed asset (scene extras), null = not an asset */
function ctMeta(gl) { const u = gl && gl.scene && gl.scene.userData; return u && u.pb_cutout && u.pb_cutout.format === CT_FORMAT ? u.pb_cutout : null; }

/* ---------------------------------------------------------------- an asset on another model */
/* joint positions (world, rest) by RIG_SPEC name */
function ctJoints(scene) { scene.updateMatrixWorld(true); const B = rfBoneMap(scene), J = {}; for (const c in B) J[c] = B[c].getWorldPosition(new THREE.Vector3()); return J; }
function ctSize(J) { const seg = (a, b) => J[a] && J[b] ? J[a].distanceTo(J[b]) : 0; let s = seg('Hips', 'Neck') + seg('Neck', 'Head');
  const l = seg('LeftUpLeg', 'LeftLeg') + seg('LeftLeg', 'LeftFoot'), r = seg('RightUpLeg', 'RightLeg') + seg('RightLeg', 'RightFoot'); s += Math.max(l, r); return s > 1e-4 ? s : 0; }
/* per asset bone the move from the source skeleton onto the target's: head to head, the bone's direction turned onto the
   target's, its length fitted (o.fit) and its thickness scaled by the body size ratio x o.thick; o.size scales both */
function ctBoneMaps(src, sJ, tJ, o) { const memo = new Map(), sz = ctSize(sJ), tz = ctSize(tJ), kb = (sz && tz ? tz / sz : 1) * (o.size || 1), kp = kb * (o.thick || 1);
  const top = new THREE.Matrix4(); { const a = sJ.Hips, b = tJ.Hips; if (a && b) top.makeTranslation(b.x, b.y, b.z).multiply(new THREE.Matrix4().makeScale(kb, kb, kb)).multiply(new THREE.Matrix4().makeTranslation(-a.x, -a.y, -a.z)); }
  const R0 = new THREE.Quaternion();
  const make = (c, Rp) => { const sh = sJ[c], th = tJ[c], tl = rfTail(c); let R = Rp ? Rp.clone() : R0.clone(), ka = kb, d = new THREE.Vector3(0, 1, 0);
    if (tl && sJ[tl] && tJ[tl]) { const sd = sJ[tl].clone().sub(sh), td = tJ[tl].clone().sub(th); if (sd.lengthSq() > 1e-10 && td.lengthSq() > 1e-10) { d = sd.clone().normalize(); R = new THREE.Quaternion().setFromUnitVectors(d, td.clone().normalize()); ka = o.fit === false ? kb : td.length() / sd.length() * (o.size || 1); } }
    const A = new THREE.Matrix4(), e = d.toArray(); const m = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) m.push((i === j ? kp : 0) + (ka - kp) * e[i] * e[j]);
    A.set(m[0], m[1], m[2], 0, m[3], m[4], m[5], 0, m[6], m[7], m[8], 0, 0, 0, 0, 1);
    const M = new THREE.Matrix4().makeTranslation(th.x, th.y, th.z).multiply(new THREE.Matrix4().makeRotationFromQuaternion(R)).multiply(A).multiply(new THREE.Matrix4().makeTranslation(-sh.x, -sh.y, -sh.z));
    return {M, R}; };
  const of = b => { if (memo.has(b)) return memo.get(b); let r; if (!b) return {M: top, R: R0}; const c = rtCanon(b.name), pb = b.parent && b.parent.isBone ? b.parent : null, P = pb ? of(pb) : null;
    if (RF_PARENT[c] !== undefined && sJ[c] && tJ[c]) r = make(c, P && P.R); else r = P || {M: top, R: R0};
    memo.set(b, r); return r; };
  return of; }
/* left <-> right name of a bone (RIG_SPEC Left / Right, _l / _r, .L / .R, L / R before a number or at the end) */
function ctTwinName(n) { const m = rfMirrorName(n); if (m !== n) return m;
  const sw = s => s === 'L' ? 'R' : s === 'R' ? 'L' : s === 'l' ? 'r' : 'l';
  let x = n.replace(/([_.\-])([LRlr])(?=$|[_.\-\d])/, (a, p, s) => p + sw(s)); if (x !== n) return x;
  x = n.replace(/([a-z])([LR])(?=$|\d)/, (a, p, s) => p + sw(s)); return x; }
/* the mirror image of an asset (left arm -> right arm): positions about the source's middle, weights onto twin bones */
function ctMirror(asset) { const sc = asset.scene, J = ctJoints(sc), mx = J.Hips ? J.Hips.x : 0, by = {}; sc.traverse(o => { if (o.isBone) by[o.name] = o; });
  const meshes = asset.meshes.map(m => { const g = m.geometry.clone(), P = g.attributes.position, N = g.attributes.normal; for (let i = 0; i < P.count; i++) { P.setX(i, 2 * mx - P.getX(i)); if (N) N.setX(i, -N.getX(i)); }
      const I = g.index.array; for (let t = 0; t < I.length; t += 3) { const a = I[t + 1]; I[t + 1] = I[t + 2]; I[t + 2] = a; }
      const bones = m.skeleton.bones.map(b => by[ctTwinName(b.name)] || b), mm = new THREE.SkinnedMesh(g, m.material); mm.name = m.name; mm.frustumCulled = false; sc.add(mm); mm.updateMatrixWorld(true);
      mm.bind(new THREE.Skeleton(bones), new THREE.Matrix4()); sc.remove(mm); return mm; });
  const flip = a => { const out = []; for (let i = a.length - 3; i >= 0; i -= 3) out.push(2 * mx - a[i], a[i + 1], a[i + 2]); return out; };   // mirrored and walked the other way round
  const meta = Object.assign({}, asset.meta, {seams: (asset.meta.seams || []).map(flip),
    bones: (asset.meta.bones || []).map(ctTwinName), root: asset.meta.root ? ctTwinName(asset.meta.root) : '', mirrored: !asset.meta.mirrored});
  return {scene: sc, meshes, meta}; }
/* read a parsed asset: {scene, meshes (the part's skinned meshes), meta} */
function ctAsset(gl) { const meta = ctMeta(gl); if (!meta) return null; gl.scene.updateMatrixWorld(true); const meshes = []; gl.scene.traverse(o => { if (o.isSkinnedMesh) meshes.push(o); }); return {scene: gl.scene, meshes, meta}; }

/* tag every mesh of a fresh parse with its place (a recipe made on one parse goes onto another parse of the same file) */
function ctTag(scene) { rfMeshes(scene).forEach((m, i) => { m.userData.ctK = i; }); return scene; }
/* the target meshes the graft may cut (shown pieces: not the ones its rig hides) */
function ctTargetMeshes(scene, rig) { return rfMeshes(scene).filter(m => m.userData.ctK != null && !(typeof rfPieceOff === 'function' && rfPieceOff(rig, m.name)) && m.visible !== false); }
/* Fit an asset onto a target. tgt = {scene (a fresh tagged parse of the target, NO rig applied), J (its joints with the
   rig applied: where the skin really bends), rig}. o = {fit, size, thick, blend (m), mirror, tint, keep: Set of mesh keys
   kept whole}. Returns a recipe {cut: {key: Uint32Array index}, parts: [{name, pos, nor, uv, idx, bones (names), si, sw, mat}],
   removed: [{key, name, tris}], seam: {src, tgt}, warn} or {error} */
/* skin tone at some spots of a mesh: texture (read once, shrunk to 256 px) x material colour, in linear light.
   spots = [[mesh, vertex index], ...]; null when nothing could be read */
const CT_TEX = new WeakMap();
function ctTexPix(tex) { const im = tex && tex.image; if (!im || !im.width) return null; if (CT_TEX.has(im)) return CT_TEX.get(im);
  let out = null; try { const W = 256, H = 256, cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(W, H) : Object.assign(document.createElement('canvas'), {width: W, height: H}), cx = cv.getContext('2d');
    cx.drawImage(im, 0, 0, W, H); out = {W, H, d: cx.getImageData(0, 0, W, H).data, flip: tex.flipY !== false}; } catch (e) { out = null; }
  CT_TEX.set(im, out); return out; }
const ctLin = c => { c /= 255; return c <= .04045 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4); };
function ctTone(spots) { let r = 0, g = 0, b = 0, n = 0;
  spots.forEach(([m, i]) => { const mat = ctMat(m.material), uv = m.geometry.attributes.uv, col = mat.color || new THREE.Color(1, 1, 1), px = mat.map && uv ? ctTexPix(mat.map) : null;
    let tr = 1, tg = 1, tb = 1; if (px) { let u = ctComp(uv, i, 0) % 1, v = ctComp(uv, i, 1) % 1; if (u < 0) u += 1; if (v < 0) v += 1; if (px.flip) v = 1 - v;
      const x = Math.min(px.W - 1, u * px.W | 0), y = Math.min(px.H - 1, v * px.H | 0), k = (y * px.W + x) * 4; if (px.d[k + 3] < 128) return; tr = ctLin(px.d[k]); tg = ctLin(px.d[k + 1]); tb = ctLin(px.d[k + 2]); }
    r += tr * col.r; g += tg * col.g; b += tb * col.b; n++; });
  return n ? new THREE.Color(r / n, g / n, b / n) : null; }
/* the skin match onto a part's material. A glTF colour can't go past 1, so a part made LIGHTER (any channel x > 1) gets
   the change baked into a copy of its texture (each texel x the match, in linear light); darker = its colour x the match */
const CT_TONED = new Map();
function ctToneMat(mat, tone) { const up = tone.r > 1.001 || tone.g > 1.001 || tone.b > 1.001, im = mat.map && mat.map.image;
  if (!up || !im || !im.width) { mat.color.multiply(tone); mat.color.r = Math.min(1, mat.color.r); mat.color.g = Math.min(1, mat.color.g); mat.color.b = Math.min(1, mat.color.b); return; }
  const key = mat.map.uuid + ':' + [tone.r, tone.g, tone.b].map(x => x.toFixed(3)).join(',');
  let tex = CT_TONED.get(key); if (!tex) { try { const cv = document.createElement('canvas'); cv.width = im.width; cv.height = im.height; const cx = cv.getContext('2d'); cx.drawImage(im, 0, 0);
      const d = cx.getImageData(0, 0, cv.width, cv.height), L = [tone.r, tone.g, tone.b].map(k => Uint8Array.from({length: 256}, (_, v) => { const x = Math.min(1, ctLin(v) * k); return Math.round(255 * (x <= .0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - .055)); }));
      for (let i = 0; i < d.data.length; i += 4) { d.data[i] = L[0][d.data[i]]; d.data[i + 1] = L[1][d.data[i + 1]]; d.data[i + 2] = L[2][d.data[i + 2]]; } cx.putImageData(d, 0, 0);
      tex = new THREE.CanvasTexture(cv); ['encoding', 'flipY', 'wrapS', 'wrapT', 'magFilter', 'minFilter', 'anisotropy', 'format'].forEach(k => { tex[k] = mat.map[k]; }); tex.offset.copy(mat.map.offset); tex.repeat.copy(mat.map.repeat); tex.name = (mat.map.name || 'skin') + '_matched';
      CT_TONED.forEach((t, k) => { if (k.split(':')[0] === mat.map.uuid) { t.dispose(); CT_TONED.delete(k); } }); if (CT_TONED.size > 6) { CT_TONED.forEach(t => t.dispose()); CT_TONED.clear(); } CT_TONED.set(key, tex); } catch (e) { console.warn('skin match: texture not readable', e); mat.color.multiply(tone); ['r', 'g', 'b'].forEach(c => { mat.color[c] = Math.min(1, mat.color[c]); }); return; } }
  mat.map = tex; mat.needsUpdate = true; }
function ctGraft(asset0, tgt, o) { o = o || {}; const asset = o.mirror ? ctMirror(asset0) : asset0, meta = asset.meta, sJ = ctJoints(asset.scene), tJ = tgt.J, of = ctBoneMaps(asset.scene, sJ, tJ, o);
  if (!sJ.Hips || !tJ.Hips) return {error: 'one of the two skeletons has no hips bone'};
  if (o.bone) return ctOnBone(asset, tgt, o, sJ, tJ);
  // 1. the part's points on the target (bone by bone), normals with them
  const parts = asset.meshes.map(m => { const g = m.geometry, n = g.attributes.position.count, P = g.attributes.position, N = g.attributes.normal, I = g.attributes.skinIndex, W = g.attributes.skinWeight, B = m.skeleton.bones;
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), v = new THREE.Vector3(), q = new THREE.Vector3(), acc = new THREE.Vector3(), an = new THREE.Vector3(), nm = new THREE.Matrix3();
    for (let i = 0; i < n; i++) { acc.set(0, 0, 0); an.set(0, 0, 0); let t = 0;
      for (let k = 0; k < 4; k++) { const w = ctComp(W, i, k); if (!(w > 0)) continue; const mp = of(B[Math.round(ctComp(I, i, k))]); acc.addScaledVector(v.fromBufferAttribute(P, i).applyMatrix4(mp.M), w);
        if (N) { nm.getNormalMatrix(mp.M); an.addScaledVector(q.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(), w); } t += w; }
      if (t <= 0) { acc.fromBufferAttribute(P, i); t = 1; } acc.multiplyScalar(1 / t); pos[i * 3] = acc.x; pos[i * 3 + 1] = acc.y; pos[i * 3 + 2] = acc.z;
      if (an.lengthSq() < 1e-12) an.set(0, 1, 0); an.normalize(); nor[i * 3] = an.x; nor[i * 3 + 1] = an.y; nor[i * 3 + 2] = an.z; }
    return {m, n, pos, nor}; });
  // 2. the seam on the target: the asset's loop carried over with the part, then laid onto the target's skin
  const TS = tgt.TS || ctSurface(ctTargetMeshes(tgt.scene, tgt.rig)); if (!TS.K) return {error: 'the model has no mesh to put it on'};
  const seamsT = [], seamsP = [], seamsR = [];
  /* where the seam sits on the target. Two ways to carry each seam point (by the part's blended skin, or by its STRONGEST
     bone only: blending pulls it off the skin when the bodies rest in other poses, a T-pose arm onto an A-pose body folds
     the armpit in by ~10 cm) x two ways to land it on the skin (nearest point, or the first skin met going out from the
     loop's middle: a thinner limb's own surface, not the chest beside it). Each gives a loop along the target's edges;
     the one closest to the seam in length and place is used */
  const el = ctEdgeLen(TS);
  const loopFor = (rig, onto) => { const pts = rig.map(r => [r.x, r.y, r.z]), near = onto ? ctOnto(TS, pts) : pts.map(p => ctNearest(TS, p[0], p[1], p[2])), vote = new Map(); near.forEach(n => vote.set(TS.isl[n], (vote.get(TS.isl[n]) || 0) + 1));
    let isl = -1, bv = 0; vote.forEach((c, k) => { if (c > bv) { bv = c; isl = k; } });
    const on = near.map((n, i) => n >= 0 && TS.isl[n] === isl ? n : ctNearest(TS, pts[i][0], pts[i][1], pts[i][2], x => TS.isl[x] === isl)), L = [];
    // the way along the target's edges that stays closest to the (smoothed) seam: far from it costs more
    const C = ctSmoothRing(rig), pen = v => { const d = ctToLine(C, TS.np[v * 3], TS.np[v * 3 + 1], TS.np[v * 3 + 2]) / el; return 1 + 4 * d * d; };
    for (let i = 0; i < on.length; i++) { const a = on[i], b = on[(i + 1) % on.length]; if (a < 0 || b < 0) continue; const p = ctPath(TS, a, b, pen); if (!p) continue; p.slice(0, -1).forEach(x => { if (L[L.length - 1] !== x) L.push(x); }); }
    const L2 = ctSimplify(L); if (L2.length < 3) return null;
    const len = Q => { let t = 0; for (let i = 0; i < Q.length; i++) t += Q[i].distanceTo(Q[(i + 1) % Q.length]); return t; }, cl = len(C), P = L2.map(v => new THREE.Vector3().fromArray(TS.np, v * 3));
    let d = 0; P.forEach(q => { d += ctToLine(C, q.x, q.y, q.z); }); d /= P.length;
    return {L: L2, rig, score: Math.abs(Math.log(Math.max(1e-6, len(P)) / Math.max(1e-6, cl))) + d / Math.max(1e-6, cl / (2 * Math.PI))}; };
  for (const flat of meta.seams || []) { const ring = ctRing(parts, flat); if (ring.length < 3) continue;
    const blend = ring.map(r => ({x: r.x, y: r.y, z: r.z})), strong = ring.map(r => { const [pi, i] = r.at[0], m = parts[pi].m, g = m.geometry, W = g.attributes.skinWeight, I = g.attributes.skinIndex; let bk = -1, bw = 0;
      for (let k = 0; k < 4; k++) { const w = ctComp(W, i, k); if (w > bw) { bw = w; bk = k; } }
      if (bk < 0) return {x: r.x, y: r.y, z: r.z}; const v = new THREE.Vector3().fromBufferAttribute(g.attributes.position, i).applyMatrix4(of(m.skeleton.bones[Math.round(ctComp(I, i, bk))]).M); return {x: v.x, y: v.y, z: v.z}; });
    let best = null; for (const rig of [blend, strong]) for (const onto of [false, true]) { const c = loopFor(rig, onto); if (c && (!best || c.score < best.score)) best = c; }
    if (!best) continue; seamsT.push(best.L); seamsP.push(ring); seamsR.push(best.rig); }
  if (!seamsT.length) return {error: 'the cut line could not be found on this model'};
  // 3. which side of the target's loop goes: the side its bones say is the part (the target bones the part's bones land on)
  const R = ctRegions(TS, seamsT), follow = ctIslandVote(TS, R), tB = rfBoneMap(tgt.scene), partSet = new Set();
  (meta.bones || []).forEach(n => { const c = rtCanon(n), b = tB[c]; if (b) partSet.add(b); });
  if (!partSet.size && meta.root) { const b = tB[rtCanon(meta.root)]; if (b) b.traverse(x => { if (x.isBone) partSet.add(x); }); }
  const score = new Float64Array(R.n), tot = new Float64Array(R.n);
  TS.meshes.forEach(M => { const ob = M.o; if (!ob.isSkinnedMesh) return; const I = ob.geometry.attributes.skinIndex, W = ob.geometry.attributes.skinWeight, BB = ob.skeleton.bones;
    for (let t = 0; t < M.I.length / 3; t++) { const r = R.reg[M.t0 + t]; if (!R.touch[r]) continue; const i = M.I[t * 3]; for (let k = 0; k < 4; k++) { const w = ctComp(W, i, k); if (!(w > 0)) continue; tot[r] += w; if (partSet.has(BB[ctComp(I, i, k)])) score[r] += w; } } });
  let gone = -1, gs = -1; for (let r = 0; r < R.n; r++) { if (!R.touch[r]) continue; const s = tot[r] > 0 ? score[r] / tot[r] : 0; const s2 = s - R.area[r] * 1e-6; if (s2 > gs) { gs = s2; gone = r; } }
  const sides = []; for (let r = 0; r < R.n; r++) if (R.touch[r]) sides.push(r);
  if (gone < 0 || sides.length < 2) return {error: 'the cut line found on this model does not go all the way round (try another model, or a cut further from a joint)'};
  if (!(gs > .05)) { let small = -1; for (let r = 0; r < R.n; r++) if (R.touch[r] && (small < 0 || R.area[r] < R.area[small])) small = r; gone = small; }   // no bone said it: the smaller side
  const goes = r => r === gone || follow[r] === gone, keep = o.keep || new Set(), cut = {}, removed = [];
  TS.meshes.forEach(M => { const T = M.I.length / 3 | 0, key = M.o.userData.ctK, out = []; let gn = 0; const kept = keep.has(key);
    for (let t = 0; t < T; t++) { const r = R.reg[M.t0 + t]; if (!kept && goes(r)) { gn++; continue; } out.push(M.I[t * 3], M.I[t * 3 + 1], M.I[t * 3 + 2]); }
    const anyGone = (() => { for (let t = 0; t < T; t++) if (goes(R.reg[M.t0 + t])) return true; return false; })();
    if (anyGone) removed.push({key, name: M.o.name || 'mesh ' + key, tris: (() => { let c = 0; for (let t = 0; t < T; t++) if (goes(R.reg[M.t0 + t])) c++; return c; })(), all: T, kept});
    if (gn) cut[key] = out.length ? Uint32Array.from(out) : new Uint32Array(3); });   // a piece cut away whole keeps one empty triangle (an empty index is written unindexed = every point drawn)
  // 4. the target's skin weights along its cut edge (by bone NAME), for the join
  //    read from the target as the game skins it (tgt.wScene: a parse with its rig file applied, painted skin included),
  //    each bone as the nearest one the plain file has (bones the rig file adds, e.g. glutes, hang on their parent)
  const rawNames = new Set(), wBy = new Map(); tgt.scene.traverse(x => { if (x.isBone) rawNames.add(x.name); });
  if (tgt.wScene) rfMeshes(tgt.wScene).forEach(m => { if (m.userData.ctK != null) wBy.set(m.userData.ctK, m); });
  const tW = (node) => { const g = TS.rep[node], mi = ctMeshOf(TS, g), M = TS.meshes[mi], i = g - M.off, w0 = wBy.get(M.o.userData.ctK), ob = w0 && w0.isSkinnedMesh && w0.geometry.attributes.position.count === M.n ? w0 : M.o, out = new Map();
    if (ob.isSkinnedMesh) { const I = ob.geometry.attributes.skinIndex, W = ob.geometry.attributes.skinWeight; for (let k = 0; k < 4; k++) { const w = ctComp(W, i, k); if (w > 0) { let b = ob.skeleton.bones[ctComp(I, i, k)]; while (b && !rawNames.has(b.name)) b = b.parent; if (b) out.set(b.name, (out.get(b.name) || 0) + w); } } }
    else { const b = ctHostBone(ob); if (b) out.set(b.name, 1); }
    let t = 0; out.forEach(w => { t += w; }); if (t > 0) out.forEach((w, n) => out.set(n, w / t)); return out; };
  // 5. part weights onto the target's bones (same name, else its RIG_SPEC name, else the nearest bone above it that the target has)
  const tByName = {}; tgt.scene.traverse(x => { if (x.isBone && !tByName[x.name]) tByName[x.name] = x; });
  const tBone = b => { let x = b; while (x && x.isBone) { const t = tByName[x.name] || tB[rtCanon(x.name)]; if (t) return t.name; x = x.parent; } return tB.Hips ? tB.Hips.name : null; };
  const R2 = (o.blend != null ? o.blend : .05);
  const recipe = {cut, parts: [], removed, warn: [], seam: {src: seamsP.length, tgt: seamsT.length}};
  parts.forEach((pt, pi) => { const m = pt.m, g = m.geometry, n = pt.n, I = g.attributes.skinIndex, W = g.attributes.skinWeight, B = m.skeleton.bones;
    const wts = []; for (let i = 0; i < n; i++) { const mw = new Map(); for (let k = 0; k < 4; k++) { const w = ctComp(W, i, k); if (!(w > 0)) continue; const nb = tBone(B[ctComp(I, i, k)]); if (nb) mw.set(nb, (mw.get(nb) || 0) + w); } wts.push(mw); }
    pt.wts = wts; });
  // 6. the seam: each part ring point snapped onto the target's cut edge (same place along the loop), the part's skin
  //    eased into it over the blend distance, weights eased into the target's, and a zip of triangles closing any gap
  const zips = [], moved = new Map();   // moved: target node -> its new place (the cut edge laid on the smooth seam)
  seamsP.forEach((ring, si) => { const L = seamsT[si], TP = L.map(v => new THREE.Vector3().fromArray(TS.np, v * 3)), TN = L.map(v => new THREE.Vector3().fromArray(TS.nn, v * 3)), TWs = L.map(tW);
    /* a cut along mesh edges zigzags a triangle wide; the target's edge points slide (along the skin, at most ~a triangle)
       onto the smoothed seam line, so the join is a clean curve, not a saw edge. Only those points move; no triangle,
       weight or bone changes, so the model's rig file still fits it */
    if (o.smoothEdge !== false) { const C = ctSmoothRing(seamsR[si]), onL = new Map(); L.forEach((v, k) => onL.set(v, k));
      const tris = new Map(); for (let t = 0; t < TS.nt; t++) { if (goes(R.reg[t]) && !keep.has(TS.meshes[TS.tm[t]].o.userData.ctK)) continue; for (let c = 0; c < 3; c++) { const v = TS.tn[t * 3 + c]; if (!onL.has(v)) continue; let a = tris.get(v); if (!a) tris.set(v, a = []); a.push(t); } }
      const at = v => moved.get(v) || new THREE.Vector3().fromArray(TS.np, v * 3), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), cr = new THREE.Vector3();
      // a triangle stays the same way up while its area keeps above a third of what it was (no folds)
      const ok = (v, p) => { for (const t of tris.get(v) || []) { const n = [0, 1, 2].map(c => TS.tn[t * 3 + c]), P0 = n.map(at), P1 = n.map((x, c) => x === v ? p : P0[c]);
          const nr = (P) => cr.crossVectors(e1.subVectors(P[1], P[0]), e2.subVectors(P[2], P[0])).clone(), a0 = nr(P0), a1 = nr(P1); if (a1.dot(a0) < a0.lengthSq() / 3) return false; } return true; };
      const near = p => { let best = null, bd = Infinity; for (let i = 0; i < C.length; i++) { const a = C[i], b = C[(i + 1) % C.length], ab = b.clone().sub(a), t = Math.max(0, Math.min(1, p.clone().sub(a).dot(ab) / Math.max(1e-12, ab.lengthSq()))), q = a.clone().addScaledVector(ab, t), d = q.distanceToSquared(p); if (d < bd) { bd = d; best = q; } } return best; };
      for (let pass = 0; pass < 2; pass++) TP.forEach((p, k) => { const d = near(p).sub(p); d.addScaledVector(TN[k], -d.dot(TN[k])); if (d.length() < 1e-6) return;
        let s = 1; for (let it = 0; it < 6 && !ok(L[k], p.clone().addScaledVector(d, s)); it++) s *= .5; if (!ok(L[k], p.clone().addScaledVector(d, s))) return;
        p.addScaledVector(d, s); moved.set(L[k], p.clone()); }); }
    const al = ctAlign(seamsR[si], TP); ring.forEach((r, i) => { const s = al.at(i); r.to = s.p; r.tn = s.n(TN); r.tw = s.w(TWs); });
    zips.push({ring, TP, TN, TWs, al}); });
  const ringPts = []; zips.forEach(z => z.ring.forEach(r => ringPts.push(r)));
  /* the part eases into the seam ALONG ITS OWN SKIN (Daniel 2026-12-27: "ripped openings"). Two steps:
     1. a best fit (move + turn + size) of the part's ring onto the seam, eased out along the part over half its length,
        so a ring that sits 10 cm off (bodies in other rest poses / sizes) is carried there by the whole shoulder, not by
        a few triangles at its edge;
     2. what is left (the ring's own shape against the seam's) spread over the blend distance by a harmonic fill (seam
        moves held, nothing moved past the blend distance, every point in between the average of its neighbours).
     Distances are walked over the part's surface (Dijkstra over its welded edges), never through the air, so skin across
     a fold (the armpit, the chest beside the arm) is never pulled to the seam. Normals and weights ease into the seam's by
     the same walked distance */
  { const base = [], N = parts.reduce((t, pt) => { base.push(t); return t + pt.n; }, 0), key = new Map(), wid = new Int32Array(N); let K = 0;
    parts.forEach((pt, pi) => { for (let i = 0; i < pt.n; i++) { const k = Math.round(pt.pos[i * 3] * 1e4) + ',' + Math.round(pt.pos[i * 3 + 1] * 1e4) + ',' + Math.round(pt.pos[i * 3 + 2] * 1e4); let w = key.get(k); if (w === undefined) { w = K++; key.set(k, w); } wid[base[pi] + i] = w; } });
    const px = new Float64Array(K * 3), nb = Array.from({length: K}, () => new Set());
    parts.forEach((pt, pi) => { for (let i = 0; i < pt.n; i++) { const w = wid[base[pi] + i]; px[w * 3] = pt.pos[i * 3]; px[w * 3 + 1] = pt.pos[i * 3 + 1]; px[w * 3 + 2] = pt.pos[i * 3 + 2]; }
      const I = pt.m.geometry.index.array; for (let t = 0; t < I.length; t += 3) for (let c = 0; c < 3; c++) { const u = wid[base[pi] + I[t + c]], v = wid[base[pi] + I[t + (c + 1) % 3]]; if (u !== v) { nb[u].add(v); nb[v].add(u); } } });
    const g = new Float64Array(K).fill(Infinity), src = new Int32Array(K).fill(-1), fixed = new Uint8Array(K), heap = [];
    const push = (d, v) => { heap.push([d, v]); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    ringPts.forEach((r, ri) => r.at.forEach(([pi, i]) => { const w = wid[base[pi] + i]; if (g[w] === 0) return; g[w] = 0; src[w] = ri; fixed[w] = 1; push(0, w); }));
    while (heap.length) { const [d, u] = pop(); if (d > g[u]) continue; for (const v of nb[u]) { const nd = d + Math.hypot(px[u * 3] - px[v * 3], px[u * 3 + 1] - px[v * 3 + 1], px[u * 3 + 2] - px[v * 3 + 2]); if (nd < g[v]) { g[v] = nd; src[v] = src[u]; push(nd, v); } } }
    /* loose pieces of the part (a nail, a strap: not joined to the seam) take the walk of the nearest joined point, so they
       follow the skin under them through the fit instead of staying behind */
    { const reached = []; for (let w = 0; w < K; w++) if (isFinite(g[w])) reached.push(w);
      if (reached.length) for (let w = 0; w < K; w++) { if (isFinite(g[w])) continue; let bd = Infinity, bw = -1; for (const r of reached) { const d = (px[w * 3] - px[r * 3]) ** 2 + (px[w * 3 + 1] - px[r * 3 + 1]) ** 2 + (px[w * 3 + 2] - px[r * 3 + 2]) ** 2; if (d < bd) { bd = d; bw = r; } }
        g[w] = g[bw] + Math.sqrt(bd); src[w] = src[bw]; } }
    let gmax = 0; for (let w = 0; w < K; w++) if (isFinite(g[w])) gmax = Math.max(gmax, g[w]);
    // 1. best fit ring -> seam (Horn: rotation from the largest eigenvector of his 4x4 matrix), size from the spread
    const A = ringPts.map(r => new THREE.Vector3(r.x, r.y, r.z)), B = ringPts.map(r => r.to.clone()), ca = new THREE.Vector3(), cb = new THREE.Vector3();
    A.forEach(v => ca.add(v)); B.forEach(v => cb.add(v)); ca.multiplyScalar(1 / Math.max(1, A.length)); cb.multiplyScalar(1 / Math.max(1, B.length));
    let sa = 0, sb = 0; const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; A.forEach((a0, i) => { const a = a0.clone().sub(ca), b0 = B[i].clone().sub(cb); sa += a.lengthSq(); sb += b0.lengthSq(); const x = [a.x, a.y, a.z], y = [b0.x, b0.y, b0.z]; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) M[r][c] += x[r] * y[c]; });
    const sc = sa > 1e-12 ? Math.max(.6, Math.min(1.6, Math.sqrt(sb / sa))) : 1, q = ctHorn(M), T = p => p.clone().sub(ca).applyQuaternion(q).multiplyScalar(sc).add(cb);
    const L1 = Math.max(R2 * 2, gmax * .5);
    // 2. what is left after the fit, spread by the harmonic fill
    const res = ringPts.map((r, i) => B[i].clone().sub(T(A[i]))); let rmax = 0; res.forEach(v => { rmax = Math.max(rmax, v.length()); });
    const RB = Math.max(R2, rmax * 1.5); recipe.seam.blend = RB; recipe.seam.fit = {scale: +sc.toFixed(3), turn: +(2 * Math.acos(Math.min(1, Math.abs(q.w))) * 180 / Math.PI).toFixed(1), move: +ca.distanceTo(cb).toFixed(3)};
    const D = new Float64Array(K * 3), band = [];
    for (let w = 0; w < K; w++) { if (fixed[w]) { const v = res[src[w]]; D[w * 3] = v.x; D[w * 3 + 1] = v.y; D[w * 3 + 2] = v.z; } else if (g[w] < RB) { band.push(w); const v = res[src[w]], f = ctSmooth(1 - g[w] / RB); D[w * 3] = v.x * f; D[w * 3 + 1] = v.y * f; D[w * 3 + 2] = v.z * f; } }
    for (let it = 0; it < 80; it++) band.forEach(w => { let sx = 0, sy = 0, sz = 0, c = 0; for (const v of nb[w]) { sx += D[v * 3]; sy += D[v * 3 + 1]; sz += D[v * 3 + 2]; c++; } if (c) { D[w * 3] = sx / c; D[w * 3 + 1] = sy / c; D[w * 3 + 2] = sz / c; } });
    /* 3. near the seam the part lies down on the skin it replaces (the model's own cut-away part): each point within
       the blend distance is moved toward the tangent plane of the nearest cut-away point, fully at the seam, fading
       out, so the join leaves the seam along the model's own surface (no lip poking out of the skin or sinking in) */
    const goneN = new Uint8Array(TS.K); let anyGone = false; for (let t = 0; t < TS.nt; t++) { if (!goes(R.reg[t]) || keep.has(TS.meshes[TS.tm[t]].o.userData.ctK)) continue; anyGone = true; for (let c = 0; c < 3; c++) goneN[TS.tn[t * 3 + c]] = 1; }
    const onSkin = (x, y, z) => { const q = ctNearest(TS, x, y, z, v => goneN[v] === 1); if (q < 0) return null; const qx = TS.np[q * 3], qy = TS.np[q * 3 + 1], qz = TS.np[q * 3 + 2], nx = TS.nn[q * 3], ny = TS.nn[q * 3 + 1], nz = TS.nn[q * 3 + 2], d = (x - qx) * nx + (y - qy) * ny + (z - qz) * nz;
      return Math.hypot(x - qx, y - qy, z - qz) > RB * 1.5 ? null : [x - nx * d, y - ny * d, z - nz * d]; };
    const v3 = new THREE.Vector3(), n3 = new THREE.Vector3();
    parts.forEach((pt, pi) => { const {pos, nor, wts} = pt; for (let i = 0; i < pt.n; i++) { const w = wid[base[pi] + i]; if (src[w] < 0 || !isFinite(g[w])) continue;
        const f1 = fixed[w] ? 1 : ctSmooth(1 - g[w] / L1); v3.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); const t = T(v3); v3.lerp(t, f1);
        pos[i * 3] = v3.x + D[w * 3]; pos[i * 3 + 1] = v3.y + D[w * 3 + 1]; pos[i * 3 + 2] = v3.z + D[w * 3 + 2];
        if (anyGone && o.lieDown !== false && !fixed[w] && g[w] < RB) { const k = ctSmooth(1 - g[w] / RB), on = onSkin(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); if (on) for (let c = 0; c < 3; c++) pos[i * 3 + c] += (on[c] - pos[i * 3 + c]) * k; }
        n3.set(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]); n3.lerp(n3.clone().applyQuaternion(q), f1);
        const f = fixed[w] ? 1 : g[w] < RB ? ctSmooth(1 - g[w] / RB) : 0, r = ringPts[src[w]];
        if (f > 0) n3.lerp(r.tn, f); n3.normalize(); nor[i * 3] = n3.x; nor[i * 3 + 1] = n3.y; nor[i * 3 + 2] = n3.z;
        if (f > 0) { const mw = new Map(); wts[i].forEach((x, b) => mw.set(b, x * (1 - f))); r.tw.forEach((x, b) => mw.set(b, (mw.get(b) || 0) + x * f)); wts[i] = mw; } } });
    /* 4. the Blend painter (Daniel 2026-12-27): dabs {p: [x, y, z] target rest space, r (m), k 0..1, shape, tone} painted over a
       bad join. Under a dab the part melts into the model: it is laid onto the model's skin (nearest point of the model left
       standing or cut away, its tangent plane), smoothed over its own surface (no jagged flap), and its colour eases into the
       skin colour of the model there (per-point colour, kept in the saved body) */
    const dabs = (o.paint || []).filter(d => d && d.p && d.r > 0); if (dabs.length) { const pw = new Float64Array(K), pc = new Float64Array(K);
      for (let w = 0; w < K; w++) { let a = 0, c = 0; dabs.forEach(d => { const dd = Math.hypot(px[w * 3] - d.p[0], px[w * 3 + 1] - d.p[1], px[w * 3 + 2] - d.p[2]); if (dd >= d.r) return; const f = ctSmooth(1 - dd / d.r) * Math.max(0, Math.min(1, d.k == null ? 1 : d.k)); if (d.shape !== false) a = 1 - (1 - a) * (1 - f); if (d.tone !== false) c = 1 - (1 - c) * (1 - f); }); pw[w] = a; pc[w] = c; }
      const cur = new Float64Array(K * 3); parts.forEach((pt, pi) => { for (let i = 0; i < pt.n; i++) { const w = wid[base[pi] + i]; for (let c = 0; c < 3; c++) cur[w * 3 + c] = pt.pos[i * 3 + c]; } });
      const anyN = () => true, onAny = (x, y, z) => { const q = ctNearest(TS, x, y, z, anyN); if (q < 0) return null; const nx = TS.nn[q * 3], ny = TS.nn[q * 3 + 1], nz = TS.nn[q * 3 + 2], d = (x - TS.np[q * 3]) * nx + (y - TS.np[q * 3 + 1]) * ny + (z - TS.np[q * 3 + 2]) * nz; return [x - nx * d, y - ny * d, z - nz * d]; };
      for (let w = 0; w < K; w++) if (pw[w] > 0 && !fixed[w]) { const on = onAny(cur[w * 3], cur[w * 3 + 1], cur[w * 3 + 2]); if (on) for (let c = 0; c < 3; c++) cur[w * 3 + c] += (on[c] - cur[w * 3 + c]) * pw[w]; }
      for (let it = 0; it < 12; it++) for (let w = 0; w < K; w++) { if (!(pw[w] > 0) || fixed[w] || !nb[w].size) continue; let sx = 0, sy = 0, sz = 0; for (const v of nb[w]) { sx += cur[v * 3]; sy += cur[v * 3 + 1]; sz += cur[v * 3 + 2]; } const n = nb[w].size, k = .5 * pw[w];
        cur[w * 3] += (sx / n - cur[w * 3]) * k; cur[w * 3 + 1] += (sy / n - cur[w * 3 + 1]) * k; cur[w * 3 + 2] += (sz / n - cur[w * 3 + 2]) * k; const on = onAny(cur[w * 3], cur[w * 3 + 1], cur[w * 3 + 2]); if (on) for (let c = 0; c < 3; c++) cur[w * 3 + c] += (on[c] - cur[w * 3 + c]) * pw[w] * .5; }
      /* ... and bends with the model there: its skin weights ease into those of the model point under it (a flap that stuck out
         in motion moves with the skin it lies on) */
      parts.forEach((pt, pi) => { let pcv = null; for (let i = 0; i < pt.n; i++) { const w = wid[base[pi] + i]; if (pw[w] > 0) { for (let c = 0; c < 3; c++) pt.pos[i * 3 + c] = cur[w * 3 + c];
          if (!fixed[w]) { const q = ctNearest(TS, pt.pos[i * 3], pt.pos[i * 3 + 1], pt.pos[i * 3 + 2], anyN), f = pw[w]; if (q >= 0) { const tw = tW(q), mw = new Map(); pt.wts[i].forEach((x, b) => mw.set(b, x * (1 - f))); tw.forEach((x, b) => mw.set(b, (mw.get(b) || 0) + x * f)); pt.wts[i] = mw; } } } if (pc[w] > 0) { pcv = pcv || new Float32Array(pt.n); pcv[i] = pc[w]; } } pt.pcv = pcv; }); } }
  // 7. the zip (into the part mesh holding most of the ring)
  zips.forEach(z => { const cnt = new Map(); z.ring.forEach(r => r.at.forEach(([pi]) => cnt.set(pi, (cnt.get(pi) || 0) + 1))); let host = 0, hv = -1; cnt.forEach((c, pi) => { if (c > hv) { hv = c; host = pi; } }); z.host = host; });
  parts.forEach((pt, pi) => { const g = pt.m.geometry, uvA = g.attributes.uv, extra = {pos: [], nor: [], uv: [], wts: [], idx: []}; let base = pt.n;
    zips.filter(z => z.host === pi).forEach(z => { const ring = z.ring, NA = ring.length, NB = z.TP.length, A0 = base, B0 = base + NA;
      ring.forEach(r => { const v = r.at.find(a => a[0] === pi) || r.at[0], j = v[1]; extra.pos.push(r.to.x, r.to.y, r.to.z); extra.nor.push(r.tn.x, r.tn.y, r.tn.z); extra.uv.push(uvA && v[0] === pi ? uvA.getX(j) : 0, uvA && v[0] === pi ? uvA.getY(j) : 0); extra.wts.push(r.tw); });
      z.TP.forEach((p, k) => { const r = ring[z.al.nearRing(k)], v = r.at.find(a => a[0] === pi) || r.at[0], j = v[1]; extra.pos.push(p.x, p.y, p.z); extra.nor.push(z.TN[k].x, z.TN[k].y, z.TN[k].z); extra.uv.push(uvA && v[0] === pi ? uvA.getX(j) : 0, uvA && v[0] === pi ? uvA.getY(j) : 0); extra.wts.push(z.TWs[k]); });
      // walk both loops by their place along the loop (ring i at uA[i], target k at uB[k], both 0..1 from the matched start)
      const uA = z.al.uA, uB = z.al.uB, ord = z.al.ord; let i = 0, k = 0; const tri = (a, b, c) => extra.idx.push(a, b, c);
      while (i < NA || k < NB) { const ia = A0 + (i % NA), ib = B0 + ord[k % NB], na = uA[Math.min(i + 1, NA)] , nb = uB[Math.min(k + 1, NB)];
        if (k >= NB || (i < NA && na <= nb)) { tri(ia, ib, A0 + ((i + 1) % NA)); i++; } else { tri(ia, ib, B0 + ord[(k + 1) % NB]); k++; } }
      base += NA + NB; });
    pt.extra = extra; });
  /* skin match (Daniel 2026-12-27 "off skin tone"): the part's colour at its seam against the model's skin on the other
     side of it; the part's colour is multiplied by the difference, so both sides meet in one tone (texture detail kept) */
  const skinOf = new Set(); ringPts.forEach(r => r.at.forEach(([pi]) => { const m = ctMat0(parts[pi].m.material); skinOf.add((m && m.map) || m); }));
  let tone = null; if (o.match !== false) { const ps = [], ts = []; ringPts.forEach(r => r.at.forEach(([pi, i]) => ps.push([parts[pi].m, i])));
    seamsT.forEach(L => L.forEach(w => { const g0 = TS.rep[w], mi = ctMeshOf(TS, g0); ts.push([TS.meshes[mi].o, g0 - TS.meshes[mi].off]); }));
    const a = ctTone(ps), b = ctTone(ts); if (a && b) { const k = (x, y) => Math.max(.05, Math.min(8, y / Math.max(1e-4, x))); tone = new THREE.Color(k(a.r, b.r), k(a.g, b.g), k(a.b, b.b));
      recipe.seam.tone = {part: '#' + a.clone().convertLinearToSRGB().getHexString(), skin: '#' + b.clone().convertLinearToSRGB().getHexString(), mult: [tone.r, tone.g, tone.b].map(x => +x.toFixed(3))}; } }
  // 8. the recipe: plain arrays + bone names (goes onto any parse of the target)
  parts.forEach(pt => { const g = pt.m.geometry, ex = pt.extra, N = pt.n + ex.pos.length / 3, pos = new Float32Array(N * 3), nor = new Float32Array(N * 3), uvA = g.attributes.uv, uv = uvA ? new Float32Array(N * 2) : null;
    /* Blend painter colour: each painted point eases into the model's skin colour nearest it (vertex colour x what the part shows there) */
    let col = null; if (pt.pcv) { col = new Float32Array(N * 3).fill(1); const m0 = ctMat0(pt.m.material), mul = tone && skinOf.has((m0 && m0.map) || m0) ? tone : new THREE.Color(1, 1, 1);
      for (let i = 0; i < pt.n; i++) { const f = pt.pcv[i]; if (!(f > 0)) continue; const q = ctNearest(TS, pt.pos[i * 3], pt.pos[i * 3 + 1], pt.pos[i * 3 + 2], () => true); if (q < 0) continue; const g0 = TS.rep[q], mi = ctMeshOf(TS, g0), sk = ctTone([[TS.meshes[mi].o, g0 - TS.meshes[mi].off]]), me = ctTone([[pt.m, i]]); if (!sk || !me) continue;
        ['r', 'g', 'b'].forEach((ch, c) => { const want = Math.max(.05, Math.min(1, sk[ch] / Math.max(1e-4, me[ch] * mul[ch]))); col[i * 3 + c] = 1 + (want - 1) * f; }); }
      /* the zip's points take the colour of the part point nearest them, so the join shows no band */
      for (let e = pt.n; e < N; e++) { const xe = ex.pos[(e - pt.n) * 3], ye = ex.pos[(e - pt.n) * 3 + 1], ze = ex.pos[(e - pt.n) * 3 + 2]; let bd = Infinity, bi = -1; for (let i = 0; i < pt.n; i++) { const d = (xe - pt.pos[i * 3]) ** 2 + (ye - pt.pos[i * 3 + 1]) ** 2 + (ze - pt.pos[i * 3 + 2]) ** 2; if (d < bd) { bd = d; bi = i; } } if (bi >= 0) for (let c = 0; c < 3; c++) col[e * 3 + c] = col[bi * 3 + c]; } }
    pos.set(pt.pos); pos.set(ex.pos, pt.n * 3); nor.set(pt.nor); nor.set(ex.nor, pt.n * 3); if (uv) { for (let i = 0; i < pt.n; i++) { uv[i * 2] = uvA.getX(i); uv[i * 2 + 1] = uvA.getY(i); } uv.set(ex.uv, pt.n * 2); }
    const I0 = g.index.array, idx = new Uint32Array(I0.length + ex.idx.length); idx.set(I0); idx.set(ex.idx, I0.length);
    // the zip's triangles face out (the way the skin's normals point there)
    for (let t = I0.length; t < idx.length; t += 3) { const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3, ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, d = nx * (nor[a] + nor[b] + nor[c]) + ny * (nor[a + 1] + nor[b + 1] + nor[c + 1]) + nz * (nor[a + 2] + nor[b + 2] + nor[c + 2]);
      if (d < 0) { const s = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = s; } }
    const all = pt.wts.concat(ex.wts), names = [], at = new Map(), si = new Uint16Array(N * 4), sw = new Float32Array(N * 4);
    all.forEach((mw, i) => { const top = [...mw].filter(e => e[1] > 1e-5).sort((x, y) => y[1] - x[1]).slice(0, 4), t = top.reduce((s, e) => s + e[1], 0) || 1;
      top.forEach(([b, w], k) => { if (!at.has(b)) { at.set(b, names.length); names.push(b); } si[i * 4 + k] = at.get(b); sw[i * 4 + k] = w / t; });
      if (!top.length) { const b = tB.Hips ? tB.Hips.name : names[0]; if (!at.has(b)) { at.set(b, names.length); names.push(b); } si[i * 4] = at.get(b); sw[i * 4] = 1; } });
    const mat = ctMat(pt.m.material); if (tone) { const m0 = ctMat0(pt.m.material); if (skinOf.has((m0 && m0.map) || m0)) ctToneMat(mat, tone); } if (o.tint && o.tint !== '#ffffff') mat.color.multiply(new THREE.Color(o.tint));
    recipe.parts.push({name: pt.m.name.replace(/^Cutout_/, 'Cutout_' + (meta.name || 'part') + '_'), pos, nor, uv, idx, zip0: I0.length, bones: names, si, sw, mat, col}); if (col) mat.vertexColors = true; });
  // the target's edge points that slid onto the seam: per mesh, [vertex, dx, dy, dz] in the mesh's own space
  recipe.move = {}; if (moved.size) TS.meshes.forEach(M => { const key = M.o.userData.ctK, inv = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().copy(M.o.matrixWorld).invert()), out = [];
    for (let i = 0; i < M.n; i++) { const q = moved.get(TS.wOf[M.off + i]); if (!q) continue; const d = new THREE.Vector3(q.x - M.P[i * 3], q.y - M.P[i * 3 + 1], q.z - M.P[i * 3 + 2]).applyMatrix3(inv); out.push(i, d.x, d.y, d.z); }
    if (out.length) recipe.move[key] = Float32Array.from(out); });
  if (!removed.length) recipe.warn.push('nothing of the model was cut away');
  { const ns = (meta.seams || []).length - seamsT.length; if (ns > 0) recipe.warn.push(ns + ' of the seams could not be placed on this model and stay open (try Fit off, Size, or erase the part\'s edge there)'); }
  return recipe; }
/* where the seam's points land on the target's skin: from the middle of the loop out through each point, the first
   skin the line meets (a limb or neck of another size: its own surface, never the chest beside it); no skin met = the
   nearest point. Returns a node per point */
function ctOnto(S, pts) { const n = pts.length, c = [0, 0, 0]; pts.forEach(p => { c[0] += p[0] / n; c[1] += p[1] / n; c[2] += p[2] / n; });
  let rad = 0; pts.forEach(p => { rad = Math.max(rad, Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2])); });
  // only triangles near the loop are tested
  const P = S.np, near = []; for (let t = 0; t < S.nt; t++) { const a = S.tn[t * 3] * 3; if (Math.hypot(P[a] - c[0], P[a + 1] - c[1], P[a + 2] - c[2]) < rad * 3) near.push(t); }
  return pts.map(p => { const d = [p[0] - c[0], p[1] - c[1], p[2] - c[2]], L = Math.hypot(d[0], d[1], d[2]) || 1; d[0] /= L; d[1] /= L; d[2] /= L;
    let bt = Infinity, bn = -1;
    for (const t of near) { const a = S.tn[t * 3] * 3, b = S.tn[t * 3 + 1] * 3, q = S.tn[t * 3 + 2] * 3;   // Moller-Trumbore
      const e1x = P[b] - P[a], e1y = P[b + 1] - P[a + 1], e1z = P[b + 2] - P[a + 2], e2x = P[q] - P[a], e2y = P[q + 1] - P[a + 1], e2z = P[q + 2] - P[a + 2];
      const hx = d[1] * e2z - d[2] * e2y, hy = d[2] * e2x - d[0] * e2z, hz = d[0] * e2y - d[1] * e2x, det = e1x * hx + e1y * hy + e1z * hz; if (Math.abs(det) < 1e-12) continue;
      const f = 1 / det, sx = c[0] - P[a], sy = c[1] - P[a + 1], sz = c[2] - P[a + 2], u = f * (sx * hx + sy * hy + sz * hz); if (u < 0 || u > 1) continue;
      const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = f * (d[0] * qx + d[1] * qy + d[2] * qz); if (v < 0 || u + v > 1) continue;
      const tt = f * (e2x * qx + e2y * qy + e2z * qz); if (tt > 1e-5 && tt < bt && tt < L * 2.5) { bt = tt; const w = [1 - u - v, u, v]; bn = S.tn[t * 3 + (w[0] >= w[1] && w[0] >= w[2] ? 0 : w[1] >= w[2] ? 1 : 2)]; } }
    return bn >= 0 ? bn : ctNearest(S, p[0], p[1], p[2]); }); }
/* the part on a bone the user picked (Daniel 2026-12-27): it rides that bone whole (every point weight 1 on it) and the
   model is kept whole (nothing cut, no seam). Placed with its root joint on the bone's joint, scaled like the bodies
   (x Size), then moved / turned by the Offset (cm) and Turn (degrees) settings about that joint. A bone only the rig file
   makes (Rig Studio's new_bones, in tgt.wScene) is placed where the rig puts it; the saved file binds it to the nearest
   bone of the plain file above it and marks it (userData.pb_ride), and rfApply re-binds it to the new bone */
function ctOnBone(asset, tgt, o, sJ, tJ) { const meta = asset.meta, find = (sc, n) => { let b = null; if (sc) sc.traverse(x => { if (!b && x.isBone && x.name === n) b = x; }); return b; };
  const tb = find(tgt.wScene, o.bone) || find(tgt.scene, o.bone); if (!tb) return {error: 'the model has no bone ' + o.bone};
  let rb = tb; while (rb && !(rb.isBone && find(tgt.scene, rb.name))) rb = rb.parent; if (!rb) return {error: 'the bone ' + o.bone + ' has no bone of the model file above it'};
  (tgt.wScene || tgt.scene).updateMatrixWorld(true); const bh = tb.getWorldPosition(new THREE.Vector3());
  asset.scene.updateMatrixWorld(true); const sr = meta.root && find(asset.scene, meta.root), rh = sr ? sr.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3();
  if (!sr) { let n = 0; asset.meshes.forEach(m => { const P = ctRestPos(m); for (let i = 0; i < P.length; i += 3) { rh.x += P[i]; rh.y += P[i + 1]; rh.z += P[i + 2]; n++; } }); rh.multiplyScalar(1 / Math.max(1, n)); }
  const sz = ctSize(sJ), tz = ctSize(tJ), k = (sz && tz ? tz / sz : 1) * (o.size || 1), off = o.off || [0, 0, 0], tu = o.turn || [0, 0, 0];
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(tu[0] * Math.PI / 180, tu[1] * Math.PI / 180, tu[2] * Math.PI / 180, 'YXZ')), at = bh.clone().add(new THREE.Vector3(off[0], off[1], off[2]).multiplyScalar(.01)), v = new THREE.Vector3();
  const recipe = {cut: {}, parts: [], removed: [], warn: [], seam: {bone: o.bone}, move: {}, bone: {name: o.bone, rides: rb.name}};
  
  asset.meshes.forEach(m => { const g = m.geometry, P = ctRestPos(m), Nr = ctRestNor(m), n = P.length / 3, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uvA = g.attributes.uv, uv = uvA ? new Float32Array(n * 2) : null;
    for (let i = 0; i < n; i++) { v.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]).sub(rh).multiplyScalar(k).applyQuaternion(q).add(at); pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z;
      v.set(Nr[i * 3], Nr[i * 3 + 1], Nr[i * 3 + 2]).applyQuaternion(q).normalize(); nor[i * 3] = v.x; nor[i * 3 + 1] = v.y; nor[i * 3 + 2] = v.z; if (uv) { uv[i * 2] = uvA.getX(i); uv[i * 2 + 1] = uvA.getY(i); } }
    const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4); for (let i = 0; i < n; i++) sw[i * 4] = 1;
    const mat = ctMat(m.material); if (o.tint && o.tint !== '#ffffff') mat.color.multiply(new THREE.Color(o.tint));
    recipe.parts.push({name: m.name.replace(/^Cutout_/, 'Cutout_' + (meta.name || 'part') + '_'), pos, nor, uv, idx: Uint32Array.from(ctIndex(g)), bones: [rb.name], ride: rb !== tb ? tb.name : '', si, sw, mat}); });
  return recipe; }
/* Horn's closed form: the turn that best lays points a onto points b, from M = sum a b^T (both about their centres).
   The quaternion is the eigenvector of his 4x4 matrix with the largest eigenvalue (Jacobi sweeps) */
function ctHorn(M) { const [[xx, xy, xz], [yx, yy, yz], [zx, zy, zz]] = M;
  const N = [[xx + yy + zz, yz - zy, zx - xz, xy - yx], [yz - zy, xx - yy - zz, xy + yx, zx + xz], [zx - xz, xy + yx, -xx + yy - zz, yz + zy], [xy - yx, zx + xz, yz + zy, -xx - yy + zz]];
  const V = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
  for (let sw = 0; sw < 30; sw++) { let off = 0; for (let p = 0; p < 4; p++) for (let r = p + 1; r < 4; r++) off += N[p][r] * N[p][r]; if (off < 1e-18) break;
    for (let p = 0; p < 4; p++) for (let r = p + 1; r < 4; r++) { if (Math.abs(N[p][r]) < 1e-15) continue; const th = (N[r][r] - N[p][p]) / (2 * N[p][r]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < 4; k++) { const a = N[k][p], b = N[k][r]; N[k][p] = c * a - s * b; N[k][r] = s * a + c * b; } for (let k = 0; k < 4; k++) { const a = N[p][k], b = N[r][k]; N[p][k] = c * a - s * b; N[r][k] = s * a + c * b; }
      for (let k = 0; k < 4; k++) { const a = V[k][p], b = V[k][r]; V[k][p] = c * a - s * b; V[k][r] = s * a + c * b; } } }
  let bi = 0; for (let i = 1; i < 4; i++) if (N[i][i] > N[bi][bi]) bi = i; const q = new THREE.Quaternion(V[1][bi], V[2][bi], V[3][bi], V[0][bi]); return q.lengthSq() > 1e-12 ? q.normalize() : new THREE.Quaternion(); }
/* the seam as a smooth closed line (4 passes of neighbour averaging) */
function ctSmoothRing(ring) { let C = ring.map(r => new THREE.Vector3(r.x, r.y, r.z)); for (let it = 0; it < 4; it++) C = C.map((p, i) => p.clone().multiplyScalar(.5).addScaledVector(C[(i + C.length - 1) % C.length], .25).addScaledVector(C[(i + 1) % C.length], .25)); return C; }
function ctToLine(C, x, y, z) { let bd = Infinity; for (let i = 0; i < C.length; i++) { const a = C[i], b = C[(i + 1) % C.length], abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z, l2 = abx * abx + aby * aby + abz * abz || 1e-12;
    const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (y - a.y) * aby + (z - a.z) * abz) / l2)), dx = a.x + abx * t - x, dy = a.y + aby * t - y, dz = a.z + abz * t - z, d = dx * dx + dy * dy + dz * dz; if (d < bd) bd = d; } return Math.sqrt(bd); }
function ctEdgeLen(S) { if (S.el) return S.el; let t = 0, n = 0; for (let a = 0; a < S.K; a += 7) for (let q = S.nbS[a]; q < S.nbS[a + 1]; q++) { const b = S.nbL[q]; t += Math.hypot(S.np[a * 3] - S.np[b * 3], S.np[a * 3 + 1] - S.np[b * 3 + 1], S.np[a * 3 + 2] - S.np[b * 3 + 2]); n++; } return S.el = n ? t / n : .01; }
const ctSmooth = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
function ctMeshOf(S, g) { let lo = 0, hi = S.meshes.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (S.meshes[m].off <= g) lo = m; else hi = m - 1; } return lo; }
/* the asset's seam ring on the moved part: per seam point the part vertices sitting on it ([part mesh, vertex]) and
   their moved position (x, y, z). Points of the seam no part vertex sits on are skipped */
function ctRing(parts, flat) { const tol = 2e-4, G = new Map(), c = .005, out = [];
  parts.forEach((pt, pi) => { const P = pt.m.geometry.attributes.position; for (let i = 0; i < pt.n; i++) { const k = ctCell(P.getX(i), P.getY(i), P.getZ(i), c); let a = G.get(k); if (!a) G.set(k, a = []); a.push([pi, i]); } });
  for (let s = 0; s < flat.length; s += 3) { const x = flat[s], y = flat[s + 1], z = flat[s + 2], at = [], cx = Math.floor(x / c), cy = Math.floor(y / c), cz = Math.floor(z / c);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) { const a = G.get((cx + i) + ',' + (cy + j) + ',' + (cz + k)); if (!a) continue;
      a.forEach(e => { const P = parts[e[0]].m.geometry.attributes.position; if (Math.abs(P.getX(e[1]) - x) < tol && Math.abs(P.getY(e[1]) - y) < tol && Math.abs(P.getZ(e[1]) - z) < tol) at.push(e); }); }
    if (!at.length) continue; const [pi, i] = at[0], p = parts[pi].pos; if (out.length && out[out.length - 1].at[0][0] === pi && out[out.length - 1].at[0][1] === i) continue;
    out.push({at, x: p[i * 3], y: p[i * 3 + 1], z: p[i * 3 + 2]}); }
  return out; }
/* match the part's ring (moved) to the target's loop. The way round (and where the target loop starts) comes from the
   loops' lengths; then each ring point is laid on the NEAREST place of the target loop (kept in order round it), so a
   ring that zigzags along its own mesh edges lands on one clean line. at(i) = that place (p, and n(TN) / w(TW) =
   normal / weights there); nearRing(k) = the ring point nearest target point k by place; ord = target points in
   walking order from the ring's start; uA / uB = places 0..1 along the target loop (uA[NA] = uB[NB] = 1) */
function ctAlign(ring, TP) { const NA = ring.length, NB = TP.length, A = ring.map(r => new THREE.Vector3(r.x, r.y, r.z));
  const lens = P => { const u = [0]; for (let i = 1; i <= P.length; i++) u.push(u[i - 1] + P[i - 1].distanceTo(P[i % P.length])); const L = u[P.length] || 1; return u.map(x => x / L); };
  const uA0 = lens(A); let best = null;
  for (const dir of [1, -1]) { let s0 = 0, sd = Infinity; TP.forEach((p, k) => { const d = p.distanceToSquared(A[0]); if (d < sd) { sd = d; s0 = k; } });
    const ord = []; for (let k = 0; k < NB; k++) ord.push(((s0 + dir * k) % NB + NB) % NB); const P = ord.map(k => TP[k]), uB = lens(P);
    const at = u => { let k = 0; while (k < NB - 1 && uB[k + 1] < u) k++; const t = (u - uB[k]) / Math.max(1e-9, uB[k + 1] - uB[k]); return {k, k2: (k + 1) % NB, t: Math.max(0, Math.min(1, t))}; };
    let cost = 0; for (let i = 0; i < NA; i += Math.max(1, NA >> 4)) { const s = at(uA0[i]); cost += P[s.k].clone().lerp(P[s.k2], s.t).distanceTo(A[i]); }
    if (!best || cost < best.cost) best = {cost, ord, uB, P}; }
  const {ord, uB, P} = best, ab = new THREE.Vector3(), q = new THREE.Vector3();
  // nearest place, looked for only within a tenth of the loop round where the ring's own length puts it (a ring that sits
  // off the seam could otherwise land on the far side of the loop and drag the points after it there)
  const cd = (u, e) => { const d = Math.abs(u - e) % 1; return Math.min(d, 1 - d); };
  const proj = (x, e) => { let bu = e, bd = Infinity; for (let j = 0; j < NB; j++) { if (cd(uB[j], e) > .12 && cd(uB[j + 1] % 1, e) > .12) continue; const a = P[j], b = P[(j + 1) % NB]; ab.subVectors(b, a); const t = Math.max(0, Math.min(1, q.subVectors(x, a).dot(ab) / Math.max(1e-12, ab.lengthSq()))); q.copy(a).addScaledVector(ab, t); const d = q.distanceToSquared(x); if (d < bd) { bd = d; bu = uB[j] + t * (uB[j + 1] - uB[j]); } } return bu; };
  // places of the ring points, unwrapped and never going backwards (a loop of one turn)
  const uR = A.map((x, i) => proj(x, uA0[i])); for (let i = 1; i < NA; i++) { while (uR[i] < uR[i - 1] - .5) uR[i] += 1; while (uR[i] > uR[i - 1] + .5) uR[i] -= 1; uR[i] = Math.min(uR[0] + 1, Math.max(uR[i], uR[i - 1])); }
  const sh = uR[0], seg = u => { u = ((u % 1) + 1) % 1; let k = 0; while (k < NB - 1 && uB[k + 1] < u) k++; const t = (u - uB[k]) / Math.max(1e-9, uB[k + 1] - uB[k]); return {a: ord[k], b: ord[(k + 1) % NB], t: Math.max(0, Math.min(1, t))}; };
  // the target loop walked from the ring's start place
  const fr = uB.slice(0, NB).map(u => (((u - sh) % 1) + 1) % 1); let k0 = 0; for (let k = 1; k < NB; k++) if (fr[k] < fr[k0]) k0 = k;
  const ord2 = [], uB2 = []; for (let w = 0; w < NB; w++) { const k = (k0 + w) % NB; ord2.push(ord[k]); uB2.push(fr[k]); } uB2.push(1);
  const uA = uR.map(u => Math.min(1, u - sh)); uA.push(1); const inv = new Int32Array(NB); ord2.forEach((k, w) => { inv[k] = w; });
  return {uA, uB: uB2, ord: ord2, at: i => { const s = seg(uR[i]), a = s.a, b = s.b;
      return {p: TP[a].clone().lerp(TP[b], s.t), n: TN => TN[a].clone().lerp(TN[b], s.t).normalize(), w: TW => { const m = new Map(); TW[a].forEach((w, n) => m.set(n, w * (1 - s.t))); TW[b].forEach((w, n) => m.set(n, (m.get(n) || 0) + w * s.t)); return m; }}; },
    nearRing: k => { const u = uB2[inv[k]]; let i = 0; while (i < NA - 1 && uA[i + 1] < u) i++; return u - uA[i] < uA[Math.min(i + 1, NA)] - u ? i : (i + 1) % NA; }}; }
/* put a recipe on a (tagged) parse of the target: its meshes lose the cut triangles, the part meshes join its skeleton.
   Returns undo() */
function ctGraftApply(scene, recipe) { scene.updateMatrixWorld(true); const old = [], added = [], byName = {}; scene.traverse(x => { if (x.isBone && !byName[x.name]) byName[x.name] = x; });
  rfMeshes(scene).forEach(m => { const ix = recipe.cut[m.userData.ctK]; if (!ix) return; const g = m.geometry; old.push([g, g.index, g.groups.map(q => Object.assign({}, q))]);
    g.setIndex(new THREE.BufferAttribute(ix.slice(), 1)); g.clearGroups(); });
  const shifted = []; rfMeshes(scene).forEach(m => { const mv = recipe.move && recipe.move[m.userData.ctK]; if (!mv) return; const P = m.geometry.attributes.position, keep = [];
    for (let q = 0; q < mv.length; q += 4) { const i = mv[q]; keep.push([i, P.getX(i), P.getY(i), P.getZ(i)]); P.setXYZ(i, P.getX(i) + mv[q + 1], P.getY(i) + mv[q + 2], P.getZ(i) + mv[q + 3]); } P.needsUpdate = true; shifted.push([P, keep]); });
  recipe.parts.forEach(p => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(p.nor, 3));
    if (p.uv) g.setAttribute('uv', new THREE.BufferAttribute(p.uv, 2)); if (p.col) g.setAttribute('color', new THREE.BufferAttribute(p.col, 3)); g.setIndex(new THREE.BufferAttribute(p.idx, 1));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(p.si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(p.sw, 4));
    const bones = p.ride && byName[p.ride] ? [byName[p.ride]] : p.bones.map(n => byName[n]); if (bones.some(b => !b)) return; const m = new THREE.SkinnedMesh(g, p.mat.clone()); m.name = p.name; if (p.ride) m.userData.pb_ride = p.ride; m.frustumCulled = false;   // pb_ride: rides a bone the rig file makes, rfApply re-binds it there
    scene.add(m); m.updateMatrixWorld(true); m.bind(new THREE.Skeleton(bones), new THREE.Matrix4()); added.push(m); });
  return () => { shifted.forEach(([P, keep]) => { keep.forEach(([i, x, y, z]) => P.setXYZ(i, x, y, z)); P.needsUpdate = true; }); added.forEach(m => { scene.remove(m); m.geometry.dispose(); }); old.forEach(([g, ix, gr]) => { g.setIndex(ix); g.clearGroups(); gr.forEach(q => g.addGroup(q.start, q.count, q.materialIndex)); }); }; }
/* the scene ready for GLTFExporter: the bones a pb_bone_map renamed get their file names back (so the clips bind) */
function ctExportScene(gl) { const ex = new THREE.Scene(); ex.userData = JSON.parse(JSON.stringify(gl.scene.userData || {})); const kids = gl.scene.children.slice(), renamed = [];
  gl.scene.traverse(o => { if (o.isBone && o.userData.srcName && o.userData.srcName !== o.name) { renamed.push([o, o.name]); o.name = o.userData.srcName; } });
  // clips name the bones as the parse renamed them: their tracks follow the bones back to the file's own names
  const back = new Map(renamed.map(([o, n]) => [n, o.name])), clips = list => (list || []).map(c => { if (!back.size) return c; const k = c.clone();
    k.tracks.forEach(t => { const d = t.name.lastIndexOf('.'), b = t.name.slice(0, d); if (back.has(b)) t.name = back.get(b) + t.name.slice(d); }); return k; });
  kids.forEach(k => ex.add(k)); return {ex, clips, done: () => { kids.forEach(k => gl.scene.add(k)); renamed.forEach(([o, n]) => { o.name = n; }); }}; }
function ctExport(scene, clips) { return new Promise((res, rej) => { try { new THREE.GLTFExporter().parse(scene, res, {binary: true, animations: clips || [], onlyVisible: false, truncateDrawRange: false}); } catch (e) { rej(e); } }); }

'use strict';
/* Rig fit (V3, Daniel 2026-12-15): "give me control over the rig placement within the models themselves ... update the
   rig skeleton base as it's far too simple".
   A base body's rig can be fixed WITHOUT touching its .glb: Rig Studio 3D (v3/tools/rigstudio3d.html) writes a sidecar
   <Base>.rig.json beside it, and every place that loads that base (Character Studio 3D, the game through char3d.js)
   applies it at load with rfApply. Delete the sidecar = the body exactly as before.
   The sidecar holds:
   - joints: model-space position of every template joint (RF_BONES). A bone that moves keeps its world rotation; the
     meshes' inverse binds are corrected so the body stays where it is at rest and only the pivots move;
   - rot (optional): {name: [x, y, z, w]} model-space turn of a joint's rest orientation (the Rotate rings);
   - weights: 'keep' (the model's own skin weights; safe for artist-weighted bodies) or 'auto' (rfAutoWeights, stored
     in skin{} so a later change of the algorithm never changes a saved rig);
   - the template's missing bones are added (fingers, toes, head top, jaw, eyes ...), so every base carries the whole
     skeleton. Clips still play: retarget.js carries each named bone's world rotation, extra bones follow their parent.
   Needs three.js r128 + retarget.js (rtCanon). Nothing here runs unless a base has a .rig.json. */
const RF_FORMAT = 'pb_rig', RF_VERSION = 1, RF_TEMPLATE = 'pb_humanoid_2';
/* the template skeleton (RIG_SPEC names): [name, parent, deform]. deform = gets skin weight from rfAutoWeights */
const RF_BONES = (() => { const B = [['Hips', null, 1], ['Spine', 'Hips', 1], ['Spine1', 'Spine', 1], ['Spine2', 'Spine1', 1], ['Neck', 'Spine2', 1],
  ['Head', 'Neck', 1], ['HeadTop_End', 'Head', 0], ['Jaw', 'Head', 0], ['LeftEye', 'Head', 0], ['RightEye', 'Head', 0]];
  ['Left', 'Right'].forEach(s => { B.push([s + 'Shoulder', 'Spine2', 1], [s + 'Arm', s + 'Shoulder', 1], [s + 'ForeArm', s + 'Arm', 1], [s + 'Hand', s + 'ForeArm', 1]);
    ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'].forEach(f => { for (let i = 1; i <= 4; i++) B.push([s + 'Hand' + f + i, i === 1 ? s + 'Hand' : s + 'Hand' + f + (i - 1), i < 4 ? 1 : 0]); });
    B.push([s + 'UpLeg', 'Hips', 1], [s + 'Leg', s + 'UpLeg', 1], [s + 'Foot', s + 'Leg', 1], [s + 'ToeBase', s + 'Foot', 1], [s + 'Toe_End', s + 'ToeBase', 0]); });
  return B; })();
const RF_PARENT = {}, RF_DEFORM = {}; RF_BONES.forEach(([n, p, d]) => { RF_PARENT[n] = p; RF_DEFORM[n] = !!d; });
/* the bone a deforming bone points at (its segment's end) */
function rfTail(n) { if (n === 'Hips') return 'Spine'; if (n === 'Spine2') return 'Neck'; if (n === 'Head') return 'HeadTop_End';
  let m = n.match(/^(Left|Right)Hand$/); if (m) return m[1] + 'HandMiddle1';
  m = n.match(/^(.*Hand\D+)(\d)$/); if (m) return m[1] + (+m[2] + 1);
  const next = {Spine: 'Spine1', Spine1: 'Spine2', Neck: 'Head', Shoulder: 'Arm', Arm: 'ForeArm', ForeArm: 'Hand', UpLeg: 'Leg', Leg: 'Foot', Foot: 'ToeBase', ToeBase: 'Toe_End'};
  m = n.match(/^(Left|Right)?(\w+)$/); const t = next[m[2]]; return t ? (m[1] || '') + t : null; }
function rfMirrorName(n) { return n.replace(/^Left/, '#').replace(/^Right/, 'Left').replace(/^#/, 'Right'); }
/* which limb a bone belongs to (skin weights never leak across limbs) */
function rfLimb(n) { const m = n.match(/^(Left|Right)(Shoulder|Arm|ForeArm|Hand)/); if (m) return m[1] + 'Arm';
  const l = n.match(/^(Left|Right)(UpLeg|Leg|Foot|Toe)/); return l ? l[1] + 'Leg' : 'Trunk'; }

/* ---- base64 <-> typed arrays (the stored skin weights) ---- */
function rfB64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
function rfUnB64(s) { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }

/* bones of a scene by canonical name (first found wins) */
function rfBoneMap(scene) { const out = {}; scene.traverse(o => { if (!o.isBone) return; const c = rtCanon(o.name); if (!out[c]) out[c] = o; }); return out; }
/* the skinned / plain meshes of a scene that make up the body (not bones, not helpers) */
function rfMeshes(scene) { const out = []; scene.traverse(o => { if (o.isMesh && o.geometry && o.geometry.attributes.position) out.push(o); }); return out; }
/* model-space joint positions of a scene as it is now (template names; missing joints left out) */
function rfJointsOf(scene) { scene.updateMatrixWorld(true); const ri = scene.matrixWorld.clone().invert(), B = rfBoneMap(scene), J = {};
  RF_BONES.forEach(([n]) => { if (B[n]) J[n] = B[n].getWorldPosition(new THREE.Vector3()).applyMatrix4(ri).toArray(); }); return J; }

/* Apply a rig (the .rig.json object) to a freshly parsed base scene, in place. Returns {added, moved, skinned}.
   scene.userData.rfFix = {canonical name: Matrix4 inv(new rest) * old rest}: parts made for the old rest (hair,
   clothes) multiply their own inverse binds by it so they stay where they were (char3d.js c3dWrap). */
function rfApply(scene, rig) {
  if (!scene || !rig || rig.format !== RF_FORMAT) return null;
  scene.updateMatrixWorld(true);
  const S = scene.matrixWorld, Si = S.clone().invert(), B = rfBoneMap(scene), old = new Map(), info = {added: 0, moved: 0, skinned: 0};
  scene.traverse(o => { if (o.isBone) old.set(o, o.matrixWorld.clone()); });
  // 1. the template's missing bones (under their parent; same world rotation as it)
  let root = B.Hips ? B.Hips.parent : scene;
  RF_BONES.forEach(([n, p]) => { if (B[n] || !rig.joints || !rig.joints[n]) return; const par = p ? B[p] : root; if (!par) return;
    const b = new THREE.Bone(); b.name = n; b.userData.rfAdded = true; par.add(b); b.updateMatrixWorld(true); B[n] = b;
    old.set(b, null); info.added++; });
  // 2. new world matrices, parents first: a template joint goes to its new spot keeping its world rotation / scale;
  //    any other bone keeps its local transform (follows its parent)
  const want = new Map(), tp = new THREE.Vector3(), tq = new THREE.Quaternion(), ts = new THREE.Vector3();
  const visit = o => { if (o.isBone) { const par = o.parent, PW = want.get(par) || par.matrixWorld, c = rtCanon(o.name), j = rig.joints && rig.joints[c];
      let W;
      if (j && B[c] === o) { const ref = old.get(o) || PW; ref.decompose(tp, tq, ts); tp.fromArray(j).applyMatrix4(S);
        const r = rig.rot && rig.rot[c]; if (r) tq.premultiply(rfModelQ(S, r));   // turned in Rig Studio: its rest orientation turns too
        W = new THREE.Matrix4().compose(tp, tq, ts); }
      else { o.updateMatrix(); W = PW.clone().multiply(o.matrix); }
      want.set(o, W); }
    o.children.forEach(visit); };
  visit(scene);
  want.forEach((W, o) => { const PW = want.get(o.parent) || o.parent.matrixWorld; const L = PW.clone().invert().multiply(W);
    L.decompose(o.position, o.quaternion, o.scale); });
  scene.updateMatrixWorld(true);
  const fix = {}; want.forEach((W, o) => { const O = old.get(o); if (!O) return; const F = W.clone().invert().multiply(O);
    if (!F.equals(new THREE.Matrix4())) { fix[rtCanon(o.name)] = F; info.moved++; } });
  scene.userData.rfFix = fix;
  // 3. every mesh: keep weights (inverse binds corrected) or take the stored auto weights (new skeleton)
  rfMeshes(scene).forEach((m, mi) => { const sk = rig.skin && (rig.skin[m.name] || rig.skin['#' + mi]);
    if (m.isSkinnedMesh) { const bones = m.skeleton.bones, inv = m.skeleton.boneInverses;
      const corr = bones.map((b, j) => { const O = old.get(b); return O ? O.clone().multiply(inv[j]) : null; });   // rest-to-bind offset of each bone (I when bound at rest)
      const C0 = corr.find(Boolean) || new THREE.Matrix4();
      if (sk && sk.n === m.geometry.attributes.position.count) {
        const nb = sk.bones.map(n => B[n] || null); if (nb.some(b => !b)) return;
        const ninv = nb.map(b => { const j = bones.indexOf(b); return want.get(b).clone().invert().multiply(j >= 0 && corr[j] ? corr[j] : C0); });
        rfSetSkin(m.geometry, sk); m.bind(new THREE.Skeleton(nb, ninv), m.bindMatrix); info.skinned++; }
      else { bones.forEach((b, j) => { if (corr[j]) inv[j].copy(want.get(b) || b.matrixWorld).invert().multiply(corr[j]); }); } }
    else if (sk && sk.n === m.geometry.attributes.position.count) {   // a plain mesh becomes skinned (a body that came without a rig)
      const nb = sk.bones.map(n => B[n] || null); if (nb.some(b => !b)) return;
      const sm = new THREE.SkinnedMesh(m.geometry, m.material); sm.name = m.name; sm.position.copy(m.position); sm.quaternion.copy(m.quaternion); sm.scale.copy(m.scale);
      m.parent.add(sm); m.parent.remove(m); sm.updateMatrixWorld(true);
      rfSetSkin(sm.geometry, sk); sm.bind(new THREE.Skeleton(nb, nb.map(b => want.get(b).clone().invert())), sm.matrixWorld.clone()); info.skinned++; } });
  return info; }
/* a model-space rotation (stored [x, y, z, w]) as a world rotation (scene matrix S) */
function rfModelQ(S, r) { const sq = new THREE.Quaternion(); S.decompose(new THREE.Vector3(), sq, new THREE.Vector3());
  return sq.clone().multiply(new THREE.Quaternion().fromArray(r)).multiply(sq.clone().invert()); }
function rfSetSkin(g, sk) { const n = sk.n, j8 = rfUnB64(sk.j), w8 = rfUnB64(sk.w), J = new Uint16Array(j8.buffer, j8.byteOffset, n * 4), W = new Float32Array(n * 4);
  for (let i = 0; i < n * 4; i++) W[i] = w8[i] / 255;
  for (let i = 0; i < n; i++) { let t = W[i * 4] + W[i * 4 + 1] + W[i * 4 + 2] + W[i * 4 + 3]; if (t <= 0) { W[i * 4] = 1; t = 1; } for (let k = 0; k < 4; k++) W[i * 4 + k] /= t; }
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(Uint16Array.from(J), 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(W, 4)); }

/* ================================================================== auto skin weights =========================
   Industry auto-riggers (Mixamo, AccuRig, Blender's bone heat after Baran & Popovic's Pinocchio) give each skin point to
   the bones it can "see", softly blended over the joints. This is a simple, predictable version of that:
   1. each vertex takes its nearest bone segment (vertices welded by position, so UV seams never split a region);
   2. per limb (arm / leg / trunk) only the largest connected piece of skin is kept: a patch cut off from the rest of its
      limb (thigh skin next to a hanging hand, waist skin under a hand on the hip) goes to the limb around it;
   3. over each joint the weight fades from the parent to the child across the plane that halves the bend, over
      soft x the limb's own thickness (elbows, knees fold on a crease, not a cut);
   4. a few smoothing passes along the skin (welded mesh), then the 4 strongest weights, normalised.
   J = {name: Vector3 (model space)}, pos = Float32Array of model-space positions, index = triangle indices or null,
   opt.normals = model-space vertex normals (optional: lets a bone own only skin it sits behind).
   Returns {bones: [names], si: Uint16Array(n*4), sw: Float32Array(n*4), label: Int16Array(n) (bone index per vertex)} */
function rfAutoWeights(J, pos, index, opt) {
  opt = Object.assign({soft: .8, smooth: 6}, opt || {});
  const n = pos.length / 3, names = RF_BONES.filter(([b, , d]) => d && J[b] && J[rfTail(b)]).map(b => b[0]), nb = names.length, bi = {};
  names.forEach((b, i) => { bi[b] = i; });
  const A = names.map(b => J[b]), D = names.map(b => J[rfTail(b)].clone().sub(J[b])), L2 = D.map(d => Math.max(1e-12, d.lengthSq()));
  const limb = names.map(rfLimb), par = names.map(b => { let p = RF_PARENT[b]; while (p && bi[p] === undefined) p = RF_PARENT[p]; return p ? bi[p] : -1; });
  // weld + neighbours
  let lo = Infinity, hi = -Infinity; for (let i = 1; i < pos.length; i += 3) { lo = Math.min(lo, pos[i]); hi = Math.max(hi, pos[i]); }
  const H = Math.max(1e-6, hi - lo), q = H * 1e-5, key = new Map(), wid = new Int32Array(n); let nw = 0;
  for (let i = 0; i < n; i++) { const k = Math.round(pos[i * 3] / q) + ',' + Math.round(pos[i * 3 + 1] / q) + ',' + Math.round(pos[i * 3 + 2] / q);
    let w = key.get(k); if (w === undefined) { w = nw++; key.set(k, w); } wid[i] = w; }
  const P = new Float32Array(nw * 3); for (let i = 0; i < n; i++) { P[wid[i] * 3] = pos[i * 3]; P[wid[i] * 3 + 1] = pos[i * 3 + 1]; P[wid[i] * 3 + 2] = pos[i * 3 + 2]; }
  const nbSet = Array.from({length: nw}, () => new Set()), tri = index ? index : null, nt = tri ? tri.length / 3 : n / 3;
  for (let t = 0; t < nt; t++) { const a = wid[tri ? tri[t * 3] : t * 3], b = wid[tri ? tri[t * 3 + 1] : t * 3 + 1], c = wid[tri ? tri[t * 3 + 2] : t * 3 + 2];
    nbSet[a].add(b).add(c); nbSet[b].add(a).add(c); nbSet[c].add(a).add(b); }
  const nbr = nbSet.map(s => Array.from(s));
  // welded normals (if given): a bone can only own skin it sits BEHIND (inside the body), a cheap stand-in for
  // Pinocchio's visibility test, so the side of the chest never goes to an arm hanging just outside it
  const NW = opt.normals ? new Float32Array(nw * 3) : null;
  if (NW) { for (let i = 0; i < n; i++) { const w = wid[i]; NW[w * 3] += opt.normals[i * 3]; NW[w * 3 + 1] += opt.normals[i * 3 + 1]; NW[w * 3 + 2] += opt.normals[i * 3 + 2]; }
    for (let w = 0; w < nw; w++) { const l = Math.hypot(NW[w * 3], NW[w * 3 + 1], NW[w * 3 + 2]) || 1; NW[w * 3] /= l; NW[w * 3 + 1] /= l; NW[w * 3 + 2] /= l; } }
  // 1. nearest segment it can see (optionally only among bones of one limb)
  const v = new THREE.Vector3(), tmp = new THREE.Vector3(), nv = new THREE.Vector3();
  const nearest = (w, lim) => { v.fromArray(P, w * 3); if (NW) nv.fromArray(NW, w * 3); let best = -1, bd = Infinity, any = -1, ad = Infinity;
    for (let k = 0; k < nb; k++) { if (lim && limb[k] !== lim) continue; const t = Math.max(0, Math.min(1, tmp.copy(v).sub(A[k]).dot(D[k]) / L2[k]));
      tmp.copy(A[k]).addScaledVector(D[k], t); const d = tmp.distanceToSquared(v); if (d < ad) { ad = d; any = k; }
      if (NW && tmp.sub(v).dot(nv) > .15 * Math.sqrt(d)) continue;   // the bone is outside the skin here
      if (d < bd) { bd = d; best = k; } }
    return best >= 0 ? best : any; };
  const lab = new Int32Array(nw); for (let w = 0; w < nw; w++) lab[w] = nearest(w);
  // 2. one connected piece per limb
  for (let pass = 0; pass < 4; pass++) { const comp = new Int32Array(nw).fill(-1), parts = [];
    for (let s = 0; s < nw; s++) { if (comp[s] >= 0) continue; const g = limb[lab[s]], mem = [s], st = [s]; comp[s] = parts.length;
      while (st.length) { const x = st.pop(); for (const y of nbr[x]) if (comp[y] < 0 && limb[lab[y]] === g) { comp[y] = parts.length; st.push(y); mem.push(y); } }
      parts.push(mem); }
    const big = {}; parts.forEach((mem, k) => { const g = limb[lab[mem[0]]]; if (big[g] === undefined || mem.length > parts[big[g]].length) big[g] = k; });
    let moved = 0;
    parts.forEach((mem, k) => { const g = limb[lab[mem[0]]]; if (big[g] === k) return; const votes = {};
      mem.forEach(x => nbr[x].forEach(y => { if (comp[y] !== k) { const h = limb[lab[y]]; votes[h] = (votes[h] || 0) + 1; } }));
      let to = null, bv = 0; for (const h in votes) if (votes[h] > bv) { bv = votes[h]; to = h; }
      if (!to) return; mem.forEach(x => { lab[x] = nearest(x, to); }); moved += mem.length; });
    if (!moved) break; }
  // limb thickness per bone: median distance of its skin to its segment
  const rad = new Float32Array(nb), lists = names.map(() => []);
  for (let w = 0; w < nw; w++) { const k = lab[w]; v.fromArray(P, w * 3); const t = Math.max(0, Math.min(1, tmp.copy(v).sub(A[k]).dot(D[k]) / L2[k]));
    lists[k].push(tmp.copy(A[k]).addScaledVector(D[k], t).distanceTo(v)); }
  lists.forEach((l, k) => { l.sort((a, b) => a - b); rad[k] = l.length ? l[l.length >> 1] : Math.sqrt(L2[k]) * .25; });
  // 3. joint blends: a vertex of bone k fades to its parent across k's head joint, and to its nearest child across that child's joint
  const kids = names.map(() => []); par.forEach((p, k) => { if (p >= 0) kids[p].push(k); });
  const unit = names.map((b, k) => D[k].clone().normalize());
  const plane = k => { const p = par[k]; const inc = A[k].clone().sub(p >= 0 ? A[p] : A[k]); if (inc.lengthSq() < 1e-12) return unit[k].clone();
    return inc.normalize().add(unit[k]).normalize(); };
  const N = names.map((b, k) => plane(k));
  // ball joints (shoulder, hip, neck) swing far: they fade over a wider band than hinges (elbow, knee)
  const wide = names.map(b => /(Arm|UpLeg|Neck|Head)$/.test(b) && !/ForeArm$/.test(b) ? 1.6 : 1);
  for (let k = 0; k < nb; k++) rad[k] *= wide[k];
  const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const Wt = Array.from({length: nw}, () => new Map());
  for (let w = 0; w < nw; w++) { const k = lab[w], m = Wt[w]; v.fromArray(P, w * 3);
    let own = 1;
    if (par[k] >= 0) { const r = Math.max(1e-5, opt.soft * rad[k]), s = tmp.copy(v).sub(A[k]).dot(N[k]); const c = smooth(-r, r, s);
      if (c < 1) { m.set(par[k], (m.get(par[k]) || 0) + own * (1 - c)); own *= c; } }
    let bc = -1, bd = Infinity; kids[k].forEach(c => { const d = v.distanceToSquared(A[c]); if (d < bd) { bd = d; bc = c; } });
    if (bc >= 0) { const r = Math.max(1e-5, opt.soft * rad[bc]), s = tmp.copy(v).sub(A[bc]).dot(N[bc]); const c = smooth(-r, r, s);
      if (c > 0) { m.set(bc, (m.get(bc) || 0) + own * c); own *= 1 - c; } }
    m.set(k, (m.get(k) || 0) + own); }
  // 4. smoothing over the welded mesh (each vertex half its own, half its neighbours'). Only along the skin, so it
  //    softens the trunk / arm and trunk / leg seams but cannot reach a hand that merely touches a thigh
  for (let it = 0; it < opt.smooth; it++) { const next = new Array(nw);
    for (let w = 0; w < nw; w++) { const m = new Map(), ns = nbr[w];
      Wt[w].forEach((x, k) => m.set(k, x * .5)); const f = ns.length ? .5 / ns.length : 0;
      if (!ns.length) Wt[w].forEach((x, k) => m.set(k, x));
      ns.forEach(y => Wt[y].forEach((x, k) => m.set(k, (m.get(k) || 0) + x * f))); next[w] = m; }
    for (let w = 0; w < nw; w++) Wt[w] = next[w]; }
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), label = new Int16Array(n);
  const wsi = new Uint16Array(nw * 4), wsw = new Float32Array(nw * 4);
  for (let w = 0; w < nw; w++) { const e = Array.from(Wt[w].entries()).sort((a, b) => b[1] - a[1]).slice(0, 4); const t = e.reduce((s, x) => s + x[1], 0) || 1;
    e.forEach(([k, x], j) => { wsi[w * 4 + j] = k; wsw[w * 4 + j] = x / t; }); }
  for (let i = 0; i < n; i++) { const w = wid[i]; label[i] = lab[w]; for (let j = 0; j < 4; j++) { si[i * 4 + j] = wsi[w * 4 + j]; sw[i * 4 + j] = wsw[w * 4 + j]; } }
  return {bones: names, si, sw, label}; }
/* auto weights -> the stored form (bytes, base64) */
function rfPackSkin(W, n) { const w8 = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { let rest = 255; const o = i * 4;
    const q = [0, 1, 2, 3].map(k => Math.round(W.sw[o + k] * 255)); const t = q.reduce((a, b) => a + b, 0); q[0] += rest - t; for (let k = 0; k < 4; k++) w8[o + k] = Math.max(0, q[k]); }
  const j16 = Uint16Array.from(W.si); return {n, bones: W.bones, j: rfB64(new Uint8Array(j16.buffer)), w: rfB64(w8)}; }

/* ================================================================== placement helpers (Rig Studio 3D) =========== */
/* the [in, out] spans of a ray through a closed body: hits sorted along the ray, paired in order */
function rfSpans(ray, meshes) { const rc = new THREE.Raycaster(ray.origin, ray.direction, 0, 1e4); const hits = rc.intersectObjects(meshes, false).map(h => h.distance).sort((a, b) => a - b);
  const d = []; hits.forEach(x => { if (!d.length || x - d[d.length - 1] > 1e-5) d.push(x); });
  const out = []; for (let i = 0; i + 1 < d.length; i += 2) out.push([d[i], d[i + 1]]); return out; }
/* move p to the middle of the body along dir (the span that holds it, else the nearest one within reach).
   Returns the span width (0 = nothing found). maxW skips spans wider than that (the torso when centring a limb) */
function rfCentreAlong(p, dir, meshes, reach, maxW) { const o = p.clone().addScaledVector(dir, -50), sp = rfSpans(new THREE.Ray(o, dir), meshes);
  let best = null, bd = Infinity; sp.forEach(([a, b]) => { const t = 50; const d = t < a ? a - t : t > b ? t - b : 0; if (d < bd && (!maxW || b - a <= maxW)) { bd = d; best = [a, b]; } });
  if (!best || bd > reach) return 0; p.copy(o).addScaledVector(dir, (best[0] + best[1]) / 2); return best[1] - best[0]; }
/* sensible spots for template joints a body is missing, from the ones it has (H = body height): fingers along the
   hand, toes to the front of the foot, head top, jaw, eyes. Rig Studio then centres them in the body. */
function rfGuessMissing(J, H) {
  const V = n => J[n] ? J[n].clone() : null, set = (n, p) => { if (!J[n] && p) J[n] = p; };
  const head = V('Head'), neck = V('Neck');
  if (head) { const hl = .12 * H; set('HeadTop_End', head.clone().add(new THREE.Vector3(0, hl * 1.05, 0)));
    set('Jaw', head.clone().add(new THREE.Vector3(0, hl * .12, hl * .12)));
    set('LeftEye', head.clone().add(new THREE.Vector3(.032 * H, hl * .45, hl * .42))); set('RightEye', head.clone().add(new THREE.Vector3(-.032 * H, hl * .45, hl * .42))); }
  ['Left', 'Right'].forEach(s => { const hand = V(s + 'Hand'), fore = V(s + 'ForeArm');
    if (hand && fore) { const a = hand.clone().sub(fore).normalize(), up = new THREE.Vector3(0, 0, 1), sd = up.sub(a.clone().multiplyScalar(up.dot(a))).normalize();
      const palm = .05 * H, seg = .021 * H, w = .042 * H;
      const off = {Index: .38, Middle: .12, Ring: -.13, Pinky: -.38}; const mid = V(s + 'HandMiddle1');
      const knuck = mid ? mid : hand.clone().addScaledVector(a, palm);
      for (const f in off) { const k1 = knuck.clone().addScaledVector(sd, off[f] * w).addScaledVector(a, f === 'Middle' ? 0 : f === 'Pinky' ? -.15 * seg : -.05 * seg);
        const L = f === 'Pinky' ? .75 : f === 'Middle' ? 1.05 : .95; for (let i = 1; i <= 4; i++) set(s + 'Hand' + f + i, k1.clone().addScaledVector(a, (i - 1) * seg * L)); }
      const t1 = hand.clone().addScaledVector(a, palm * .25).addScaledVector(sd, w * .45), td = a.clone().add(sd).normalize();
      for (let i = 1; i <= 4; i++) set(s + 'HandThumb' + i, t1.clone().addScaledVector(td, (i - 1) * seg * 1.05)); }
    const foot = V(s + 'Foot'); if (foot) { const toe = V(s + 'ToeBase') || foot.clone().add(new THREE.Vector3(0, -foot.y * .7, .09 * H)); toe.y = Math.min(toe.y, .015 * H); set(s + 'ToeBase', toe);
      set(s + 'Toe_End', new THREE.Vector3(toe.x, toe.y, toe.z + .045 * H)); } });
  if (!J.Spine1 && J.Spine && J.Spine2) J.Spine1 = J.Spine.clone().lerp(J.Spine2, .5);
  if (!J.Neck && head && J.Spine2) J.Neck = J.Spine2.clone().lerp(head, .6);
  return J; }
/* ---- Auto place (an unrigged or badly rigged standing body: feet on y = 0, facing +Z, arms down or in an A-pose).
   Joint spots follow common humanoid rigs (Mixamo / VRM / the reference viewers Daniel showed): hips just below the
   navel, thigh joints INSIDE the top of each thigh at the groin, knees / ankles in the middle of the leg, neck at its
   base, head at the top of the neck, clavicles beside the neck, the arm joint in the shoulder ball, elbows / wrists in
   the middle of the arm. The body is cut into thin height slices (surface samples); the legs are followed up from the
   feet slice by slice (so a hand hanging beside a thigh is never taken for it), the arms down from the armpits.
   Returns {name: Vector3} for the main joints (fingers / toes / face come from rfGuessMissing). */
function rfSurface(meshes, count) { const tris = [], v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]; let tot = 0;
  meshes.forEach(m => { const g = m.geometry, P = g.attributes.position, I = g.index ? g.index.array : null, nt = I ? I.length / 3 : P.count / 3, M = m.matrixWorld;
    for (let t = 0; t < nt; t++) { for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(P, I ? I[t * 3 + k] : t * 3 + k).applyMatrix4(M);
      const a = new THREE.Vector3().subVectors(v[1], v[0]).cross(new THREE.Vector3().subVectors(v[2], v[0])).length() / 2; if (a <= 0) continue;
      tot += a; tris.push([v[0].clone(), v[1].clone(), v[2].clone(), tot]); } });
  const out = new Float32Array(count * 3); let s = 12345; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < count; i++) { const r = rnd() * tot; let lo = 0, hi = tris.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (tris[m][3] < r) lo = m + 1; else hi = m; }
    const T = tris[lo]; let a = rnd(), b = rnd(); if (a + b > 1) { a = 1 - a; b = 1 - b; }
    out[i * 3] = T[0].x + (T[1].x - T[0].x) * a + (T[2].x - T[0].x) * b; out[i * 3 + 1] = T[0].y + (T[1].y - T[0].y) * a + (T[2].y - T[0].y) * b; out[i * 3 + 2] = T[0].z + (T[1].z - T[0].z) * a + (T[2].z - T[0].z) * b; }
  return out; }
function rfAutoPlace(meshes) {
  const P = rfSurface(meshes, 160000), n = P.length / 3; let y0 = Infinity, y1 = -Infinity, xa = Infinity, xb = -Infinity;
  for (let i = 0; i < n; i++) { y0 = Math.min(y0, P[i * 3 + 1]); y1 = Math.max(y1, P[i * 3 + 1]); xa = Math.min(xa, P[i * 3]); xb = Math.max(xb, P[i * 3]); }
  const H = y1 - y0, cx = (xa + xb) / 2, dy = .004 * H, gap = .008 * H, step = .005 * H, NS = Math.floor(H / step);
  const bins = Array.from({length: NS + 1}, () => []); for (let i = 0; i < n; i++) bins[Math.min(NS, Math.floor((P[i * 3 + 1] - y0) / step))].push(i);
  const slice = y => { const k = Math.round((y - y0) / step), pts = []; for (let j = k - 1; j <= k + 1; j++) if (bins[j]) bins[j].forEach(i => { if (Math.abs(P[i * 3 + 1] - y) < dy) pts.push(i); });
    pts.sort((a, b) => P[a * 3] - P[b * 3]); const cl = []; let cur = [];
    pts.forEach(i => { if (cur.length && P[i * 3] - P[cur[cur.length - 1] * 3] > gap) { cl.push(cur); cur = []; } cur.push(i); }); if (cur.length) cl.push(cur);
    return cl.filter(c => c.length >= 5).map(c => { let sx = 0, sz = 0, za = Infinity, zb = -Infinity; c.forEach(i => { sx += P[i * 3]; sz += P[i * 3 + 2]; za = Math.min(za, P[i * 3 + 2]); zb = Math.max(zb, P[i * 3 + 2]); });
      return {x0: P[c[0] * 3], x1: P[c[c.length - 1] * 3], x: sx / c.length, z: (za + zb) / 2, zs: za + (zb - za) * .42, w: P[c[c.length - 1] * 3] - P[c[0] * 3], d: zb - za, n: c.length}; }); };
  const at = (y, x, z) => new THREE.Vector3(x, y, z);
  // legs: from the ankles up, each side following the piece nearest its last centre, until both sides are one piece
  const legs = {L: [], R: []}; let crotch = null;
  { let yy = y0 + .04 * H, c = slice(yy).filter(p => Math.abs(p.x - cx) < .2 * H).sort((a, b) => a.x - b.x);
    if (c.length >= 2) { let l = c[c.length - 1], r = c[0];
      for (yy = y0 + .04 * H; yy < y0 + .7 * H; yy += step) { const s = slice(yy); if (!s.length) continue;
        const near = q => s.reduce((b, p) => !b || Math.abs(p.x - q.x) < Math.abs(b.x - q.x) ? p : b, null), nl = near(l), nr = near(r);
        if (nl === nr || Math.abs(nl.x - l.x) > .05 * H || Math.abs(nr.x - r.x) > .05 * H) { crotch = yy; break; }
        legs.L.push([yy, nl]); legs.R.push([yy, nr]); l = nl; r = nr; } } }
  if (crotch === null) crotch = y0 + .47 * H;
  // armpit: going down from the shoulders, the first height with pieces out on both sides of the trunk
  let armpit = y0 + .72 * H;
  for (let yy = y0 + .85 * H; yy > y0 + .55 * H; yy -= step) { const s = slice(yy); if (s.length >= 3 && s[0].x < cx - .06 * H && s[s.length - 1].x > cx + .06 * H) { armpit = yy; break; } }
  // neck: the thinnest trunk slice between the shoulders and the head
  let neck = null; for (let yy = y0 + .78 * H; yy < y0 + .94 * H; yy += step) { const s = slice(yy).filter(p => Math.abs(p.x - cx) < .08 * H); if (!s.length) continue;
    const w = Math.max(...s.map(p => p.x1)) - Math.min(...s.map(p => p.x0)); if (!neck || w < neck.w) neck = {y: yy, w, z: s.reduce((a, p) => a + p.z, 0) / s.length}; }
  if (!neck) neck = {y: y0 + .86 * H, w: .06 * H, z: 0};
  const trunk = y => { const s = slice(y).filter(p => Math.abs(p.x - cx) < .12 * H); if (!s.length) return null; const big = s.reduce((a, b) => a.n > b.n ? a : b); return big; };
  const J = {}, tz = y => { const t = trunk(y); return t ? t.zs : neck.z; };
  J.Hips = at(crotch + .055 * H, cx, tz(crotch + .055 * H));
  J.Neck = at(neck.y - .028 * H, cx, tz(neck.y - .028 * H)); J.Head = at(neck.y + .018 * H, cx, neck.z);
  const sp = [J.Hips.y, J.Neck.y]; ['Spine', 'Spine1', 'Spine2'].forEach((k, i) => { const y = sp[0] + (sp[1] - sp[0]) * [.22, .48, .76][i]; J[k] = at(y, cx, tz(y)); });
  // arms: the outermost pieces from the armpit down to the fingertips
  const arms = {L: [], R: []};
  { let l = null, r = null; for (let yy = armpit; yy > y0 + .2 * H; yy -= step) { const s = slice(yy); if (s.length < 2) continue;
      const ol = s[s.length - 1], or = s[0]; const okL = ol.x > cx + .05 * H && (!l || Math.abs(ol.x - l.x) < .04 * H), okR = or.x < cx - .05 * H && (!r || Math.abs(or.x - r.x) < .04 * H);
      if (okL) { arms.L.push([yy, ol]); l = ol; } if (okR) { arms.R.push([yy, or]); r = or; }
      if (!okL && !okR && l && r) break; } }
  ['L', 'R'].forEach(s => { const side = s === 'L' ? 'Left' : 'Right', sg = s === 'L' ? 1 : -1, A = arms[s], G = legs[s];
    if (A.length > 4) { const top = A[0][1], ext = A.map(([y, p]) => at(y, p.x, p.z)), L = [0];
      for (let i = 1; i < ext.length; i++) L.push(L[i - 1] + ext[i].distanceTo(ext[i - 1]));
      const shoulder = at(armpit + .035 * H, top.x - sg * .15 * top.w, top.z), tot = L[L.length - 1] + shoulder.distanceTo(ext[0]);
      const along = f => { let d = f * tot - shoulder.distanceTo(ext[0]); if (d <= 0) return shoulder.clone().lerp(ext[0], f * tot / shoulder.distanceTo(ext[0]));
        for (let i = 1; i < ext.length; i++) if (L[i] >= d) return ext[i - 1].clone().lerp(ext[i], (d - L[i - 1]) / Math.max(1e-6, L[i] - L[i - 1])); return ext[ext.length - 1].clone(); };
      J[side + 'Arm'] = shoulder; J[side + 'ForeArm'] = along(.42); J[side + 'Hand'] = along(.755); J[side + 'HandMiddle1'] = along(.875); J[side + 'HandMiddle4'] = ext[ext.length - 1].clone();
      // clavicle: level with the shoulder ball, beside the neck (a sloped clavicle makes every clip shrug: retarget.js lines bone directions up)
      J[side + 'Shoulder'] = at(shoulder.y + .004 * H, cx + (shoulder.x - cx) * .28, (shoulder.z + J.Neck.z) / 2 + .008 * H); }
    if (G.length > 4) { const yAt = y => { let b = G[0]; G.forEach(g => { if (Math.abs(g[0] - y) < Math.abs(b[0] - y)) b = g; }); return b[1]; };
      const narrow = (a, b) => { let best = null; G.forEach(([y, p]) => { if (y < y0 + a * H || y > y0 + b * H) return; if (!best || p.w < best[1].w) best = [y, p]; }); return best; };
      const kn = narrow(.24, .32) || [y0 + .28 * H, yAt(y0 + .28 * H)], an = narrow(.03, .075) || [y0 + .05 * H, yAt(y0 + .05 * H)];
      const th = yAt(crotch - .03 * H);
      J[side + 'UpLeg'] = at(crotch + .025 * H, th.x - sg * .1 * th.w, th.z); J[side + 'Leg'] = at(kn[0], kn[1].x, kn[1].z); J[side + 'Foot'] = at(an[0], an[1].x, an[1].z - .1 * an[1].d);
      let fz = -Infinity, fp = null; for (let i = 0; i < n; i++) if (P[i * 3 + 1] < y0 + .05 * H && Math.sign(P[i * 3] - cx) === sg && P[i * 3 + 2] > fz) { fz = P[i * 3 + 2]; fp = i; }
      if (fp !== null) { J[side + 'Toe_End'] = at(y0 + .01 * H, J[side + 'Foot'].x, fz); J[side + 'ToeBase'] = J[side + 'Foot'].clone().lerp(J[side + 'Toe_End'], .62); J[side + 'ToeBase'].y = y0 + .018 * H; } } });
  J.HeadTop_End = at(y1, cx, J.Head.z);
  return {J, H, crotch, armpit, neck: neck.y}; }

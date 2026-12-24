'use strict';
/* Interaction Studio 3D engine (Daniel 2026-12-24: "more than 1 character ... collision between meshes, physics based
   collisions ... both the meshes receiving the impact and the meshes causing the impact, how those impacts differ based
   on the weights, softness"). v3/tools/interactionstudio3d.html is the page; README "Interaction Studio 3D".

   How it works
   - Every actor is a body c3dBuild made (js/char3d.js). Its clips are laid out on a timeline and read frame by frame
     (IX.compose): that is the TARGET motion.
   - The body is cut into the 18 parts of SEGS, each with a weight (de Leva 1996 shares x the part's own measured volume).
     A part's collision shape is its own SKIN: a map of the skin's distance round the bone (NH heights x NA angles) plus
     points spread over the skin, so a chest, a nose or a boot collides where its mesh is. Weapons collide as their mesh's
     points and a thin capsule.
   - The physics (XPBD, Mueller et al. 2020, small substeps) simulates only the DEVIATION from the target motion. Nothing
     touched = deviation 0 = the clip exactly as it was made (Daniel's top rule). A contact pushes both parts by their
     weights; joints pass it along the body; muscles (joint springs) pull each part back to the clip and go slack for a
     moment where a hit lands (Zordan & Hodgins 2002).
   - Softness: a contact is a spring as stiff as the two skins in series (flesh gets stiffer as it bottoms out), so soft
     parts let the other sink in, slow it down over a longer time and take most of the dent; hard ones stop it dead.
   - Balance: the extrapolated centre of mass (Hof 2005: position + speed / sqrt(g / height)) against the feet. Inside:
     sways back. Outside: catches itself with steps. Far outside: falls (a ragdoll with weak muscles), then stays or gets up.
   - Anchors (Daniel 2026-12-24: "lock any anchor of a character to a space so even if they are bumped that part will stay
     there, forcing the body to work around it"): opt.pins lock a joint to a point in the scene. The part then hangs on
     that point (it can only turn about it, or not at all) and joints, muscles and steps carry the rest of the body.
   - Skin dents (IX.Dents) are drawn at playback from the solved poses: each skin gives way by its share of the softness,
     bulges round the contact and wobbles back.
   Plain script, global IX. Needs three.js, retarget.js, char3d.js. */
var IX = (function () {
  const FPS = 60, DT = 1 / FPS, SUB = 12, H = DT / SUB, G = 9.81, NH = 14, NA = 20;
  /* part: [name, parent, weight share, joint spring N m / rad at 70 kg, skin stiffness N / m, flesh thickness m, most it may turn off the clip (rad)] */
  const P = {Hips: [null, .118, 0, 9000, .045, 9], Spine: ['Hips', .08, 480, 7000, .05, .4], Spine1: ['Spine', .083, 480, 10000, .032, .4], Spine2: ['Spine1', .152, 480, 14000, .03, .4],
    Neck: ['Spine2', .014, 95, 20000, .012, .38], Head: ['Neck', .055, 80, 60000, .006, .45]};
  const LIMB = {Shoulder: ['Spine2', .012, 420, 18000, .015, .35], Arm: ['Shoulder', .0265, 170, 12000, .024, 1.7], ForeArm: ['Arm', .015, 120, 22000, .012, 1.5], Hand: ['ForeArm', .006, 30, 40000, .008, 1],
    UpLeg: ['Hips', .145, 620, 9000, .045, 1.3], Leg: ['UpLeg', .045, 420, 20000, .018, 1.4], Foot: ['Leg', .0135, 130, 50000, .008, .6]};
  const SEGS = Object.keys(P).map(n => ({n, par: P[n][0], k: P[n]}));
  ['Left', 'Right'].forEach(s => Object.keys(LIMB).forEach(n => { const p = LIMB[n][0]; SEGS.push({n: s + n, par: LIMB[p] ? s + p : p, k: LIMB[n]}); }));
  /* the groups the page shows softness for */
  const GROUPS = {head: ['Head', 'Neck'], chest: ['Spine2', 'Spine1'], belly: ['Spine'], hips: ['Hips'], arms: ['Shoulder', 'Arm', 'ForeArm'], hands: ['Hand'], thighs: ['UpLeg'], shins: ['Leg', 'Foot']};
  const GROUP_NAMES = {head: 'Head', chest: 'Chest / breasts', belly: 'Belly', hips: 'Hips / glutes', arms: 'Arms', hands: 'Hands', thighs: 'Thighs', shins: 'Shins / feet'};
  const bare = n => n.replace(/^(Left|Right)/, '');
  const groupOf = n => { const b = bare(n); for (const g in GROUPS) if (GROUPS[g].indexOf(b) >= 0) return g; return 'chest'; };
  const PART_NAME = {Hips: 'hips', Spine: 'belly', Spine1: 'stomach', Spine2: 'chest', Neck: 'neck', Head: 'head', Shoulder: 'shoulder', Arm: 'upper arm', ForeArm: 'forearm', Hand: 'hand', UpLeg: 'thigh', Leg: 'shin', Foot: 'foot'};
  const partName = (n, wp) => wp ? 'weapon' : (/^Left/.test(n) ? 'left ' : /^Right/.test(n) ? 'right ' : '') + PART_NAME[bare(n)];

  /* ================================================================== small maths on plain arrays ========== */
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v, smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const len = a => Math.hypot(a[0], a[1], a[2]), unit = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
  const conj = q => [-q[0], -q[1], -q[2], q[3]], qn = q => { const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; };
  function rot(q, v) { const x = q[0], y = q[1], z = q[2], w = q[3], tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
    return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx]; }
  function q2m(q) { const x = q[0], y = q[1], z = q[2], w = q[3]; return [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y), 2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x), 2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)]; }
  const irot = (q, v) => rot([-q[0], -q[1], -q[2], q[3]], v);
  function qexp(r) { const a = len(r); if (a < 1e-9) return qn([r[0] / 2, r[1] / 2, r[2] / 2, 1]); const s = Math.sin(a / 2) / a; return [r[0] * s, r[1] * s, r[2] * s, Math.cos(a / 2)]; }
  function qlog(q) { const s = q[3] < 0 ? -1 : 1, v = [q[0] * s, q[1] * s, q[2] * s], l = len(v); if (l < 1e-9) return [2 * v[0], 2 * v[1], 2 * v[2]]; const a = 2 * Math.atan2(l, q[3] * s); return mul(v, a / l); }
  function nlerp(a, b, t) { const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1; return qn([a[0] + (b[0] * s - a[0]) * t, a[1] + (b[1] * s - a[1]) * t, a[2] + (b[2] * s - a[2]) * t, a[3] + (b[3] * s - a[3]) * t]); }
  const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

  const TV = new THREE.Vector3(), TQ = new THREE.Quaternion(), TS = new THREE.Vector3(), TM = new THREE.Matrix4();

  /* ================================================================== an actor's collision body ============= */
  const HAIR = /hair|lash|brow|eye|teeth|tongue|ponytail|tail/i;
  /* skin points used by the physics and the dents: every visible mesh but hair / lashes */
  function bodyMeshes(ch) { return ch.meshes.filter(m => m.mesh.visible && !HAIR.test(m.name || '') && m.slot !== 'hair' && m.slot !== 'eyebrows' && m.slot !== 'beard').map(m => m.mesh); }
  /* build the collision body of a c3dBuild character standing in its rest pose. Returns {segs, by, bones, weight, ...} */
  function buildBody(ch, wmeshes) {
    c3dRestPose(ch); const R = ch.root, at0 = [R.position.clone(), R.rotation.clone()]; R.position.set(0, 0, 0); R.rotation.set(0, 0, 0); R.updateMatrixWorld(true);   // measured standing at the origin, facing +Z
    const segs = SEGS.filter(s => ch.bones[s.n]).map(s => { const b = ch.bones[s.n], q = b.getWorldQuaternion(new THREE.Quaternion()).toArray(), p = b.getWorldPosition(new THREE.Vector3()).toArray();
      return {n: s.n, k: s.k, group: groupOf(s.n), bone: b, q0: q, p0: p, pts: [], cells: null}; });
    const by = {}; segs.forEach((s, i) => { by[s.n] = i; });
    segs.forEach((s, i) => { let p = SEGS.find(x => x.n === s.n).par; while (p && by[p] === undefined) p = SEGS.find(x => x.n === p).par; s.par = p ? by[p] : -1; });
    /* which part a bone's skin belongs to: itself, else the nearest part up the skeleton; flesh bones are marked soft */
    const segOfBone = b => { for (let x = b; x; x = x.parent) { if (x.isBone) { const c = rtCanon(x.name); if (by[c] !== undefined && segs[by[c]].bone === x) return by[c]; if (by[x.name] !== undefined && segs[by[x.name]].bone === x) return by[x.name]; } } return -1; };
    const isFlesh = b => /pec|breast|bust|glute|butt|Swing_(Jiggle|Sag)/i.test(b.name) && !/thigh|leg/i.test(b.name);
    /* the axis of a part: from its joint to its child joint (or its skin's far end) */
    const childOf = {Hips: 'Spine', Spine: 'Spine1', Spine1: 'Spine2', Spine2: 'Neck', Neck: 'Head', Head: 'HeadTop_End', Shoulder: 'Arm', Arm: 'ForeArm', ForeArm: 'Hand', Hand: 'HandMiddle1', UpLeg: 'Leg', Leg: 'Foot', Foot: 'ToeBase'};
    segs.forEach(s => { const side = /^(Left|Right)/.exec(s.n), c = ch.bones[(side ? side[0] : '') + childOf[bare(s.n)]] || null;
      let a = c ? sub(c.getWorldPosition(new THREE.Vector3()).toArray(), s.p0) : [0, bare(s.n) === 'Head' ? .2 : -.1, 0]; if (len(a) < 1e-4) a = [0, .1, 0];
      if (bare(s.n) === 'Head' || bare(s.n) === 'Hips') a = [0, Math.max(.12, Math.abs(a[1])), 0];   // upright: the head / pelvis map turns about the vertical
      s.len = len(a); const u = unit(a); let e1 = Math.abs(u[2]) < .9 ? [0, 0, 1] : [1, 0, 0]; e1 = unit(sub(e1, mul(u, dot(e1, u)))); const e2 = cross(u, e1);
      s.ax = irot(s.q0, u); s.e1 = irot(s.q0, e1); s.e2 = irot(s.q0, e2); s.raw = []; });
    /* skin: dense samples of every triangle, in the frame of the part that holds it most */
    const v = new THREE.Vector3(), info = [];
    bodyMeshes(ch).forEach(o => { const g = o.geometry, pa = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, n = pa.count, B = o.skeleton.bones, sb = B.map(segOfBone), fl = B.map(isFlesh);
      const W = new Float32Array(n * 3), S = new Int16Array(n), F = new Float32Array(n), acc = new Map();
      o.updateMatrixWorld(true); const M = B.map((b, j) => new THREE.Matrix4().multiplyMatrices(b.matrixWorld, o.skeleton.boneInverses[j])), t = new THREE.Vector3(), p = new THREE.Vector3();
      for (let i = 0; i < n; i++) { acc.clear(); v.fromBufferAttribute(pa, i).applyMatrix4(o.bindMatrix); p.set(0, 0, 0); let f = 0;
        for (let k = 0; k < 4; k++) { const w = sw.array[i * 4 + k]; if (!w) continue; const j = si.array[i * 4 + k]; p.addScaledVector(t.copy(v).applyMatrix4(M[j]), w); acc.set(sb[j], (acc.get(sb[j]) || 0) + w); if (fl[j]) f += w; }
        let best = -1, bw = 0; acc.forEach((w, k) => { if (w > bw && k >= 0) { bw = w; best = k; } }); S[i] = best; F[i] = Math.min(1, f * 1.4); W[i * 3] = p.x; W[i * 3 + 1] = p.y; W[i * 3 + 2] = p.z; }
      const ix = g.index ? g.index.array : null, nt = ix ? ix.length / 3 : n / 3, P0 = i => [W[i * 3], W[i * 3 + 1], W[i * 3 + 2]];
      for (let q = 0; q < nt; q++) { const a = ix ? ix[q * 3] : q * 3, b = ix ? ix[q * 3 + 1] : q * 3 + 1, c = ix ? ix[q * 3 + 2] : q * 3 + 2; if (S[a] < 0) continue;
        const A = P0(a), BB = P0(b), C = P0(c), e = Math.max(len(sub(A, BB)), len(sub(A, C)), len(sub(BB, C))), K = Math.min(8, Math.max(1, Math.ceil(e / .012)));
        for (let x = 0; x <= K; x++) for (let y = 0; y <= K - x; y++) { const u = x / K, w = y / K, r = 1 - u - w, near = r >= u && r >= w ? a : u >= w ? b : c, s = segs[S[near]]; if (!s) continue;
          const pt = [A[0] * r + BB[0] * u + C[0] * w, A[1] * r + BB[1] * u + C[1] * w, A[2] * r + BB[2] * u + C[2] * w]; s.raw.push([irot(s.q0, sub(pt, s.p0)), F[near], o, near]); } }
      info.push({o, S}); });
    segs.forEach(s => finishSeg(s));
    /* weight: volume of the measured shape x 1000 kg / m3, shared half by anatomy half by the shape */
    const vol = segs.reduce((t, s) => t + s.vol, 0), hh = ch.restH || 1.7;
    /* clothes and hair make the measured volume too big: the build (kg / m2) is pulled two thirds of the way to an average 22 */
    const auto = clamp(22 * hh * hh * Math.pow(vol * 1000 / (22 * hh * hh), .35), 5, 1500), sh = segs.reduce((t, s) => t + s.k[1], 0);
    segs.forEach(s => { s.share = .5 * s.k[1] / sh + .5 * s.vol / vol; });
    const hipY = segs[by.Hips].p0[1] - ch.root.position.y, body = {ch, segs, by, auto: Math.round(auto), h: ch.restH || 1.7, hipY, wps: []};
    segs.forEach(s => { delete s.raw; });
    (wmeshes || []).forEach(w => addWeapon(body, w)); segs.forEach(s => { s.bones = []; }); R.position.copy(at0[0]); R.rotation.copy(at0[1]); R.updateMatrixWorld(true);
    return body; }
  /* one part: the skin map, its volume + centre, and the points the physics tests */
  function finishSeg(s) { const R = s.raw, hs = R.map(r => dot(r[0], s.ax)).sort((a, b) => a - b), type = bare(s.n);
    if (!hs.length) { s.h0 = 0; s.h1 = s.len; s.map = new Float32Array(NH * NA).fill(.03); s.soft = new Float32Array(NH * NA); s.vol = 1e-4; s.c = mul(s.ax, s.len / 2); s.rad = s.len; s.pts = []; s.rmax = .03; return; }
    s.h0 = hs[Math.floor(hs.length * .004)]; s.h1 = hs[Math.ceil(hs.length * .996) - 1]; if (s.h1 - s.h0 < .02) s.h1 = s.h0 + .02;
    const map = new Float32Array(NH * NA), soft = new Float32Array(NH * NA), dh = (s.h1 - s.h0) / NH, free = type === 'Head' || type === 'Foot' || type === 'Hand'; s.free = free;
    const vox = new Map(), cs = type === 'Hand' ? .014 : type === 'Foot' || type === 'Head' ? .022 : /ForeArm|Leg|^Arm|Neck/.test(type) ? .028 : .036;
    R.forEach(r => { const p = r[0], h = dot(p, s.ax), x = dot(p, s.e1), y = dot(p, s.e2), rho = Math.hypot(x, y); if (h < s.h0 || h > s.h1) return;
      const i = Math.min(NH - 1, Math.floor((h - s.h0) / dh)), j = ((Math.floor((Math.atan2(y, x) / (2 * Math.PI) + 1) * NA)) % NA + NA) % NA, c = i * NA + j;
      if (rho > map[c]) { map[c] = rho; soft[c] = r[1]; }
      const key = Math.round(p[0] / cs) + ',' + Math.round(p[1] / cs) + ',' + Math.round(p[2] / cs), old = vox.get(key); if (!old || rho > old[1]) vox.set(key, [r, rho]); });
    /* cells with no skin (a cut end, under the arm): from their neighbours */
    for (let pass = 0; pass < 8; pass++) { const add2 = []; for (let i = 0; i < NH; i++) for (let j = 0; j < NA; j++) { if (map[i * NA + j] > 0) continue; let t = 0, k = 0;
        [[0, 1], [0, -1], [1, 0], [-1, 0]].forEach(([a, b]) => { const ii = i + a; if (ii < 0 || ii >= NH) return; const m = map[ii * NA + (j + b + NA) % NA]; if (m > 0) { t += m; k++; } }); if (k) add2.push([i * NA + j, t / k]); }
      if (!add2.length) break; add2.forEach(([c, m]) => { map[c] = m; }); }
    s.map = map; s.soft = soft; let V = 0, C = [0, 0, 0], rm = 0;
    for (let i = 0; i < NH; i++) for (let j = 0; j < NA; j++) { const r = map[i * NA + j], a = (j + .5) / NA * 2 * Math.PI, dv = .5 * r * r * (2 * Math.PI / NA) * dh, cr = r * 2 / 3, h = s.h0 + (i + .5) * dh; rm = Math.max(rm, r); V += dv;
      C = add(C, mul(add(mul(s.ax, h), add(mul(s.e1, Math.cos(a) * cr), mul(s.e2, Math.sin(a) * cr))), dv)); }
    s.vol = Math.max(1e-5, V) * (type === 'Shoulder' ? .35 : 1);   // the shoulder's map runs through the chest
     s.c = mul(C, 1 / s.vol); s.rmax = rm; s.dh = dh;
    /* points on the outside only (a cell's outermost skin) */
    vox.forEach(([r, rho]) => { const p = r[0], h = dot(p, s.ax), j = ((Math.floor((Math.atan2(dot(p, s.e2), dot(p, s.e1)) / (2 * Math.PI) + 1) * NA)) % NA + NA) % NA, i = clamp(Math.floor((h - s.h0) / dh), 0, NH - 1);
      if (rho < map[i * NA + j] * .8 && !free) return; s.pts.push({l: p, f: r[1], o: r[2], v: r[3]}); });
    s.rad = Math.max(...R.filter((r, i) => i % 7 === 0).map(r => len(sub(r[0], s.c))), .03); }
  /* the weapons a built character holds, once their models are in: [{side, root}] for buildBody */
  async function weaponsOf(ch) { const L = []; ch.root.traverse(o => { if (o.userData && o.userData.pbw) L.push({side: o.userData.pbwSide, root: o}); });
    for (let i = 0; i < 100 && L.some(w => { let k = 0; w.root.traverse(o => { if (o.isMesh) k++; }); return !k; }); i++) await new Promise(r => setTimeout(r, 50)); return L; }
  /* a weapon's mesh (under Weapon_R / Weapon_L): rides on that hand */
  function addWeapon(body, w) { const side = w.side === 'L' ? 'Left' : 'Right', i = body.by[side + 'Hand']; if (i === undefined) return; const s = body.segs[i], pts = [], v = new THREE.Vector3(), bone = w.root.parent; bone.updateWorldMatrix(true, false); bone.matrixWorld.decompose(TV, TQ, TS); const bp = TV.toArray(), bq = TQ.toArray();
    w.root.updateMatrixWorld(true); w.root.traverse(o => { if (!o.isMesh || !o.geometry || o.material && o.material.side === THREE.BackSide) return; const pa = o.geometry.attributes.position, st = Math.max(1, Math.floor(pa.count / 4000));
      for (let k = 0; k < pa.count; k += st) pts.push(irot(bq, sub(v.fromBufferAttribute(pa, k).applyMatrix4(o.matrixWorld).toArray(), bp))); });
    if (pts.length < 3) return; const c = mul(pts.reduce((t, p) => add(t, p), [0, 0, 0]), 1 / pts.length); let a = pts.reduce((b, p) => len(sub(p, c)) > len(sub(b, c)) ? p : b, pts[0]), b = pts.reduce((m, p) => len(sub(p, a)) > len(sub(m, a)) ? p : m, pts[0]);
    if (len(a) > len(b)) { const t = a; a = b; b = t; }   // a = hand end
    const u = unit(sub(b, a)), L = len(sub(b, a)), N = Math.max(4, Math.min(48, Math.round(L / .03))), bins = Array.from({length: N}, () => []);
    pts.forEach(p => { bins[clamp(Math.floor(dot(sub(p, a), u) / L * N), 0, N - 1)].push(p); }); const out = []; let r = 0, rn = 0;
    bins.forEach(q => { if (!q.length) return; const m = mul(q.reduce((t, p) => add(t, p), [0, 0, 0]), 1 / q.length); let w1 = q[0], wd = 0; q.forEach(p => { const d = len(sub(p, m)); if (d > wd) { wd = d; w1 = p; } }); r += wd; rn++;
      out.push({l: m, f: 0}, {l: w1, f: 0}); if (wd > .015) out.push({l: sub(mul(m, 2), w1), f: 0}); });
    const kg = w.kg || clamp(L * 1.1, .4, 4), wp = {seg: i, weapon: true, side: w.side, a, b, len: L, r: clamp(r / Math.max(1, rn) * .35, .008, .05), pts: out, kg, auto: +kg.toFixed(2), rad: L / 2, c: mul(add(a, b), .5)};
    wp.bone = bone; wp.own = {a, b, c: wp.c, pts: out}; body.wps.push(wp); weaponsNow(body); }
  /* the grip bone moves in the hand (clips turn it): the weapon's points in the hand's frame, as posed now */
  function weaponsNow(body) { body.wps.forEach(w => { const hb = body.segs[w.seg].bone; hb.matrixWorld.decompose(TV, TQ, TS); const p = TV.toArray(), q = TQ.toArray(); w.bone.matrixWorld.decompose(TV, TQ, TS); const o = irot(q, sub(TV.toArray(), p)), t = qmul(conj(q), TQ.toArray()), f = l => add(rot(t, l), o);
      w.a = f(w.own.a); w.b = f(w.own.b); w.c = f(w.own.c); w.pts = w.own.pts.map(x => ({l: f(x.l), f: 0})); }); }
  /* depth of a point (part-local) under a part's skin: {d (> 0 = inside), n (part-local, outward), f (soft flesh there)} or null */
  function mapDepth(s, p, margin, out) { const h = dot(p, s.ax); if (h < s.h0 - margin || h > s.h1 + margin) return false;
    const x = dot(p, s.e1), y = dot(p, s.e2), rho = Math.hypot(x, y); if (rho > s.rmax + margin) return false;
    const fi = clamp((h - s.h0) / s.dh - .5, 0, NH - 1.001), i = Math.floor(fi), u = fi - i, fj = (Math.atan2(y, x) / (2 * Math.PI) + 1) * NA - .5, j0 = Math.floor(fj), w = fj - j0, a = ((j0 % NA) + NA) % NA, b = (a + 1) % NA, M = s.map;
    const r00 = M[i * NA + a], r01 = M[i * NA + b], r10 = M[(i + 1) * NA + a], r11 = M[(i + 1) * NA + b], r = (r00 * (1 - w) + r01 * w) * (1 - u) + (r10 * (1 - w) + r11 * w) * u;
    let d = r - rho; if (d < -margin) return false;
    const dh = clamp(((r10 - r00) * (1 - w) + (r11 - r01) * w) / s.dh, -1.5, 1.5), da = clamp(((r01 - r00) * (1 - u) + (r11 - r10) * u) * NA / (2 * Math.PI) / Math.max(rho, r * .5, .01), -1.2, 1.2);
    const cx = rho > 1e-5 ? x / rho : 1, cy = rho > 1e-5 ? y / rho : 0, nx = cx + cy * da, ny = cy - cx * da, L = Math.sqrt(nx * nx + ny * ny + dh * dh); d /= L;
    let n = [0, 1, 2].map(k => (s.e1[k] * nx + s.e2[k] * ny - s.ax[k] * dh) / L);
    if (s.free || true) { const e = bare(s.n) === 'Head' ? [Infinity, s.h1 - h] : bare(s.n) === 'Foot' ? [h - s.h0, s.h1 - h] : bare(s.n) === 'Hand' ? [Infinity, s.h1 - h] : null;
      if (e) { if (e[1] < d) { d = e[1]; n = s.ax.slice(); } if (e[0] < d) { d = e[0]; n = mul(s.ax, -1); } } }
    if (d < -margin) return false;
    out.d = d; out.n = n; const S = s.soft; out.f = (S[i * NA + a] * (1 - w) + S[i * NA + b] * w) * (1 - u) + (S[(i + 1) * NA + a] * (1 - w) + S[(i + 1) * NA + b] * w) * u; return true; }

  /* ================================================================== a clip on the timeline -> target frames ===== */
  /* bones the clips move, read straight from the tracks (no mixer: any frame, any order) */
  function sampler(clip, model) { const T = []; clip.tracks.forEach(tr => { const m = /^(.*)\.(quaternion|position)$/.exec(tr.name); if (!m) return; const b = model.getObjectByName(m[1]); if (!b || /^Swing_/.test(m[1])) return;
      T.push({b, q: m[2] === 'quaternion', ip: tr.createInterpolant(new Float32Array(m[2] === 'quaternion' ? 4 : 3))}); });
    return {dur: clip.duration, T, at(t) { const o = new Map(); T.forEach(x => { const v = Array.from(x.ip.evaluate(clamp(t, 0, clip.duration))); const e = o.get(x.b) || {}; if (x.q) e.q = v; else e.p = v; o.set(x.b, e); }); return o; }}; }
  /* blocks: [{s: sampler, t (start s), in, out (s in the clip), speed, loop}], idle: sampler | null, dur s ->
     {n, bones, q: Float32Array(n x bones x 4), hips: Float32Array(n x 3)} in the model's own frame */
  function compose(ch, blocks, idle, dur) { const n = Math.max(2, Math.round(dur * FPS) + 1), set = new Map(), hips = ch.bones.Hips, hipRest = (ch.hipRest || hips.position).toArray();
    const B = blocks.slice().sort((a, b) => a.t - b.t).map(b => { const len0 = Math.max(.02, (b.out || b.s.dur) - (b.in || 0)), sp = b.speed || 1, L = len0 / sp, h0 = hipsAt(b.s, b.in || 0), h1 = hipsAt(b.s, b.out || b.s.dur), tr = h0 && h1 ? sub(h1, h0) : [0, 0, 0];
      return Object.assign({}, b, {len0, L, end: b.t + L * Math.max(1, b.loop || 1), h0, tr}); });
    function hipsAt(s, t) { const e = s.at(t).get(hips); return e && e.p || null; }
    /* the hips' ground plane is the model's, not the hips' parent's (a Blender root is turned): work in model space */
    ch.root.updateMatrixWorld(true); const M = new THREE.Matrix4().copy(ch.root.matrixWorld).invert().multiply(hips.parent.matrixWorld), Mi = M.clone().invert(), v = new THREE.Vector3();
    const toM = p => v.fromArray(p).applyMatrix4(M).toArray(), toP = p => v.fromArray(p).applyMatrix4(Mi).toArray();
    [...B.map(b => b.s), idle].forEach(s => s && s.T.forEach(x => { if (!set.has(x.b)) set.set(x.b, set.size); }));
    if (!set.has(hips)) set.set(hips, set.size);
    const bones = [...set.keys()], nb = bones.length, Q = new Float32Array(n * nb * 4), HP = new Float32Array(n * 3), rest = bones.map(b => (ch.rest.get(b) || {q: b.quaternion}).q.toArray());
    /* ground travel each block leaves behind (moves of 25 cm or more, as the game: GLB_RM_MIN) */
    const stand = toM(idle && hipsAt(idle, 0) || hipRest); let org = [0, 0, 0]; B.forEach(b => { b.org = org.slice(); { const s0 = b.h0 ? toM(b.h0) : stand; b.sh = [stand[0] - s0[0], 0, stand[2] - s0[2]]; }   // a move starts where the body stands, wherever its file keeps the hips
      const a = b.h0 ? toM(b.h0) : null, z = b.h0 ? toM(add(b.h0, b.tr)) : null, d = a ? sub(z, a) : [0, 0, 0]; b.mtr = Math.hypot(d[0], d[2]) >= .25 ? [d[0], 0, d[2]] : [0, 0, 0]; b.own = b.mtr;
      const go = (b.go || 0) * b.L, dir = (b.dir || 0) * Math.PI / 180; b.go3 = [Math.sin(dir) * go, 0, Math.cos(dir) * go]; b.mtr = add(b.mtr, b.go3);   // a move made on the spot can be given ground speed (m/s)
      org = add(org, mul(b.mtr, Math.max(1, b.loop || 1))); });
    const read = (s, t, off) => { const e = s.at(t), q = bones.map((b, i) => (e.get(b) || {}).q || rest[i]), hp = toM((e.get(hips) || {}).p || hipRest); return {q, h: add(hp, off)}; };
    const mix = (a, b, w) => ({q: a.q.map((x, i) => nlerp(x, b.q[i], w)), h: lerp3(a.h, b.h, w)});
    const under = t => { let off = [0, 0, 0]; B.forEach(b => { if (b.end <= t) off = add(b.org, mul(b.mtr, Math.max(1, b.loop || 1))); }); if (idle) return read(idle, idle.dur > .05 ? t % idle.dur : 0, off);
      let last = null; B.forEach(b => { if (b.end <= t) last = b; }); if (last) return inBlock(last, last.end - 1e-4); return B.length ? inBlock(B[0], B[0].t) : {q: rest, h: toM(hipRest)}; };
    const inBlock = (b, t) => { const k = clamp(Math.floor((t - b.t) / b.L), 0, Math.max(1, b.loop || 1) - 1), lt = clamp(t - b.t - k * b.L, 0, b.L) * (b.speed || 1) + (b.in || 0); return read(b.s, lt, add(add(add(b.org, b.sh), mul(b.mtr, k)), mul(b.go3, clamp(t - b.t - k * b.L, 0, b.L) / b.L))); };
    for (let f = 0; f < n; f++) { const t = f / FPS, FADE = .12; let cur = null, act = B.filter(b => t >= b.t && t < b.end);
      if (!act.length) cur = under(t); else { const b = act[act.length - 1]; cur = inBlock(b, t); const prev = act.length > 1 ? inBlock(act[act.length - 2], t) : null;
        const u = (t - b.t) / FADE; if (u < 1 && b.t > 0) cur = mix(prev || under(Math.min(t, b.t + 1e-4)), cur, smooth(u));
        const o = (b.end - t) / FADE; if (o < 1 && idle && !B.some(x => x !== b && x.t <= b.end + .02 && x.end > b.end)) cur = mix(under(b.end + 1e-4), cur, smooth(o)); }
      cur.q.forEach((q, i) => { Q.set(q, (f * nb + i) * 4); }); HP.set(toP(cur.h), f * 3); }
    return {n, bones, q: Q, hips: HP, busy: Uint8Array.from({length: n}, (_, f) => B.some(b => f / FPS >= b.t && f / FPS < b.end) ? 1 : 0)}; }
  /* put frame f of a composed motion on the skeleton */
  function poseTarget(ch, C, f) { f = clamp(f, 0, C.n - 1); const nb = C.bones.length; for (let i = 0; i < nb; i++) C.bones[i].quaternion.fromArray(C.q, (f * nb + i) * 4); ch.bones.Hips.position.fromArray(C.hips, f * 3); }

  /* ================================================================== the simulation ============================== */
  /* actors: [{id, body, C (compose result), opt}]; opt = {weight kg, tone, balance, soft, softs {group: x}, hold (true = follows its clip whatever hits it),
     fall 'auto' | 'never', after 'stay' | 'up', weapon 'solid' | 'cut', getup: composed getup motion | null,
     pins [{part, p: [x, y, z] (world), q: world turn | null (null = it may turn about the spot), t0, t1 (s), ease (s)}]}; W = {strength, friction, gravity}
     A Sim runs frame by frame (step()) and keeps the poses: out[i] = {q: Float32Array(n x segs x 4), hip: Float32Array(n x 3), dev: Float32Array(n)} */
  function Sim(actors, W) { this.W = Object.assign({strength: 1, friction: .5, bounce: .25, on: true}, W || {}); this.f = 0; this.events = []; this.live = new Map(); this.n = Math.max(...actors.map(a => a.C.n));
    this.A = actors.map(a => prep(a, this.n)); this.cand = []; }
  function prep(a, n) { const b = a.body, o = a.opt, M = o.weight || b.auto, ms = M / 70, A = {a, b, o, M, n, S: [], anc: [0, 0], ancT: [0, 0], st: 'up', feet: {}, out: {q: new Float32Array(n * b.segs.length * 4), hip: new Float32Array(n * 3), dev: new Float32Array(n), st: new Uint8Array(n)}};
    const g = o.softs || {}, tone = o.tone === undefined ? 1 : o.tone; poseTarget(b.ch, a.C, 0); b.ch.root.updateMatrixWorld(true); weaponsNow(b);
    A.S = b.segs.map((s, i) => { const wps = b.wps.filter(w => w.seg === i), wm = wps.reduce((t, w) => t + (w.kgSet || w.kg), 0), m0 = Math.max(.15, M * s.share), m = m0 + wm; let c = mul(s.c, m0); wps.forEach(w => { c = add(c, mul(w.c, w.kgSet || w.kg)); }); c = mul(c, 1 / m);
      const L = Math.max(.08, s.h1 - s.h0), r = Math.max(.03, s.rmax * .7); let I = m0 * (L * L / 12 + r * r / 4) + m0 * Math.pow(len(sub(c, s.c)), 2); wps.forEach(w => { I += (w.kgSet || w.kg) * (w.len * w.len / 12 + Math.pow(len(sub(w.c, c)), 2)); });
      const sf = Math.max(.05, (o.soft === undefined ? 1 : o.soft) * (g[s.group] === undefined ? 1 : g[s.group]));
      return {s, i, m, I: Math.max(I, .004 * ms), w: o.hold ? 0 : 1 / m, wi: o.hold ? 0 : 1 / Math.max(I, .004 * ms), c, k: s.k[2] * ms * tone * (wm ? 6 : 1), kc: s.k[3] / Math.pow(sf, 1.3), th: s.k[4] * Math.min(2.5, sf), sf, lim: wm ? .6 : s.k[5],   /* a held weapon: a firm grip, the stop runs up the arm */
       
        x: [0, 0, 0], q: [0, 0, 0, 1], T: [0, 0, 0], Tq: [0, 0, 0, 1], dx: [0, 0, 0], dq: [0, 0, 0, 1], v: [0, 0, 0], om: [0, 0, 0], vT: [0, 0, 0], wT: [0, 0, 0], relax: 0}; });
    A.pins = (o.hold ? [] : o.pins || []).filter(P => b.by[P.part] !== undefined).map(P => { const S = A.S[b.by[P.part]], c = chainOf(A, S); return {S, p: P.p, q: P.q, t0: P.t0 || 0, t1: P.t1 === undefined ? 1e9 : P.t1, ease: P.ease === undefined ? .3 : P.ease, root: c.root, reach: c.reach, w: S.w, wi: S.wi, on: false}; });
    A.dead = true; return A; }

  /* ------------------------------------------------ anchors: a joint locked to a spot */
  const org = S => sub(S.x, rot(S.q, S.c)), LIMBS = /^(Left|Right)(ForeArm|Hand|Leg|Foot)$/;
  /* what a locked joint hangs the body on: the shoulder / hip its limb starts at and how far that can be; for the trunk how far it may lean */
  function chainOf(A, S) { let L = 0, i = S.i; const seg = A.b.segs; if (!LIMBS.test(S.s.n)) { const h = seg[A.b.by.Hips].p0; return {root: i, reach: .06 + .3 * Math.max(0, S.s.p0[1] - h[1])}; }
    while (LIMBS.test(seg[i].n)) { L += len(sub(seg[i].p0, seg[seg[i].par].p0)); i = seg[i].par; } return {root: i, reach: L * .96, limb: true}; }
  const limbOf = P => LIMBS.test(P.S.s.n);
  /* every substep: which anchors hold now, and where (a late one glides there first) */
  function pinStep(A, t) { let on = false; A.pins.forEach(P => { const S = P.S, now = t >= P.t0 - 1e-6 && t < P.t1; if (now) on = true;
      if (now && !P.on) { P.on = true; P.from = org(S); P.fq = S.q.slice(); P.glide = Math.max(P.ease, len(sub(P.p, P.from)) / 2.5, 1e-3); S.w = 0; S.wi = P.q ? 0 : 1 / (S.I + S.m * dot(S.c, S.c)); A.dead = false; }
      else if (!now && P.on) { P.on = false; S.w = P.w; S.wi = P.wi; S.pv = S.pq = null; A.S.forEach(X => { X.loose = 1; }); }
      if (now) { const u = smooth(A.warm === undefined ? P.t0 <= 0 ? 1 : (t - P.t0) / P.glide : A.warm); S.pv = lerp3(P.from, P.p, u); S.pq = P.q ? nlerp(P.fq, P.q, u) : null; } });
    /* the limb that is held goes along with the body instead of steering it */
    if (on) { A.S.forEach(X => { X.loose = 1; }); A.pins.forEach(P => { if (P.on && limbOf(P)) for (let i = P.S.i; i !== P.root; i = A.S[i].s.par) A.S[i].loose = A.S[A.S[i].s.par].loose = .4; }); }
    A.pinOn = on; }
  const held = S => { if (S.pq) S.q = S.pq; S.x = add(S.pv, rot(S.q, S.c)); };
  /* every frame: a clip that walks away from its anchor is held back by as much as it is past reach (the body stays in reach, the move plays on) */
  function tether(A, most) { const e = [0, 0]; if (!A.frozen) for (let k = 0; k < 2; k++) A.pins.forEach(P => { if (!P.on) return; const r = A.X1[P.root].p, d = [P.S.pv[0] - r[0] - A.anc[0] - e[0], P.S.pv[1] - r[1], P.S.pv[2] - r[2] - A.anc[1] - e[1]], h = Math.hypot(d[0], d[2]), max = limbOf(P) ? Math.sqrt(Math.max(0, P.reach * P.reach - d[1] * d[1])) : P.reach; if (h > max) { const m = (h - max) / h; e[0] += d[0] * m; e[1] += d[2] * m; } });
    const l = Math.hypot(e[0], e[1]), m = l > most ? most / l : 1; A.tAnc = [e[0] * m, e[1] * m]; }
  /* anchors that hold from the start: the scene opens with the body already settled round them */
  function warmUp(sim, A) { if (!A.pins.some(P => P.t0 <= 0 && P.t1 > 0)) return; A.X0 = A.X1; const all = sim.A; sim.A = [A];
    for (let k = 0; k < 90; k++) { A.warm = Math.min(1, k / 45); pinStep(A, 0); tether(A, .03); A.C = com(A); A.give = 0; for (let s = 0; s < SUB; s++) sim.sub(0, false, 0); A.S.forEach(S => { S.v = mul(S.v, .8); S.om = mul(S.om, .8); }); }
    A.S.forEach(S => { S.v = [0, 0, 0]; S.om = [0, 0, 0]; }); A.tAnc = [0, 0]; delete A.warm; sim.A = all; }
  /* target world transforms of every part at frame f (+ the skin points as posed: fingers, toes), relative to nothing else */
  function targets(A, f) { const a = A.a, ch = a.body.ch, src = A.play || a.C; let ff = A.play ? f - A.playF : f; poseTarget(ch, src, ff); const save = ch.root.matrix.clone(); ch.root.updateMatrixWorld(true);
    const X = A.S.map(S => { S.s.bone.matrixWorld.decompose(TV, TQ, TS); return {p: TV.toArray(), q: TQ.toArray()}; });
    const R = A.play ? A.playX : A.clipX; if (R) { X.forEach(x => { x.p = add(rot(R.q, x.p), R.p); x.q = qmul(R.q, x.q); }); }
    return X; }
    /* where the hand's / foot's own skin points sit in the part's frame at this pose (closed fists, bent toes) */
  function liveBody(body) { weaponsNow(body); body.segs.forEach(s => { const t = bare(s.n); if (t !== 'Hand' && t !== 'Foot') { s.live = s.pts; return; }
      const cache = new Map(), v = new THREE.Vector3(), r = new THREE.Vector3(), t2 = new THREE.Vector3(); s.bone.matrixWorld.decompose(TV, TQ, TS); const bp = TV.toArray(), bq = TQ.toArray();
      s.live = s.pts.map(p => { const o = p.o, g = o.geometry; let M = cache.get(o); if (!M) { M = new Map(); cache.set(o, M); }
        const si = g.attributes.skinIndex.array, sw = g.attributes.skinWeight.array; v.fromBufferAttribute(g.attributes.position, p.v).applyMatrix4(o.bindMatrix); r.set(0, 0, 0);
        for (let k = 0; k < 4; k++) { const w = sw[p.v * 4 + k]; if (!w) continue; const j = si[p.v * 4 + k]; let m = M.get(j); if (!m) { m = new THREE.Matrix4().multiplyMatrices(o.skeleton.bones[j].matrixWorld, o.skeleton.boneInverses[j]); M.set(j, m); } r.addScaledVector(t2.copy(v).applyMatrix4(m), w); }
        return {l: irot(bq, sub(r.toArray(), bp)), f: p.f}; });
      let c = [0, 0, 0]; s.live.forEach(p => { c = add(c, p.l); }); s.hc = mul(c, 1 / Math.max(1, s.live.length)); }); }
  function livePts(A) { liveBody(A.b); A.S.forEach(S => { S.pts = S.s.live; if (S.s.hc) S.hc = S.s.hc; }); }
  Sim.prototype.begin = function () { this.A.forEach(A => { A.X1 = targets(A, 0); livePts(A); A.S.forEach((S, i) => { setT(S, A.X1[i].p, A.X1[i].q); S.x = S.T.slice(); S.q = S.Tq.slice(); }); A.dead = true; feetInit(A); warmUp(this, A); this.keep(A, 0); }); this.f = 0; };
  const setT = (S, p, q) => { S.T = add(p, rot(q, S.c)); S.Tq = q; };
  function feetInit(A) { ['LeftFoot', 'RightFoot'].forEach(n => { const i = A.b.by[n]; if (i !== undefined) A.feet[n] = {i, a: [0, 0], from: [0, 0], to: [0, 0], t: 1, lift: 0}; }); A.floor = A.S.map(S => Math.min(...(S.pts.length ? S.pts : [{l: S.c}]).map(p => p.l ? 0 : 0), 0)); }
  /* store frame f: the clip's own numbers while nothing deviates */
  Sim.prototype.keep = function (A, f) { const o = A.out, k = A.S.length; if (f >= A.n) return; let dev = 0;
    A.S.forEach((S, i) => { o.q.set(S.q, (f * k + i) * 4); dev = Math.max(dev, len(S.dx), len(qlog(S.dq)) * .15); }); const h = A.S[A.b.by.Hips]; o.hip.set(sub(h.x, rot(h.q, h.c)), f * 3); o.dev[f] = A.moved || A.play || A.frozen ? Math.max(dev, 1e-6) : dev; o.st[f] = {up: 0, step: 1, fall: 2, down: 3, rise: 4}[A.st]; };
  /* one frame */
  Sim.prototype.step = function () { if (this.f >= this.n - 1) return false; const f0 = this.f, f1 = f0 + 1, me = this;
    this.A.forEach(A => { A.X0 = A.X1; if (!A.frozen) { A.X1 = targets(A, f1); livePts(A); } balance(A, f0, me); if (A.pinOn) { const a = A.X0[A.b.by.Hips].p, b = A.X1[A.b.by.Hips].p; tether(A, Math.hypot(b[0] - a[0], b[2] - a[2]) * 1.2 + .002); } });
    this.broad();
    const on = this.W.on; for (let s = 1; s <= SUB; s++) this.sub(s / SUB, on, f0);
    this.A.forEach(A => { settle(A); this.keep(A, f1); }); this.f = f1; this.closeEvents(f1); return true; };

  /* ------------------------------------------------ balance: sway, step, fall, get up */
  function com(A) { let D = [0, 0, 0], V = [0, 0, 0], y = 0; A.S.forEach(S => { D = add(D, mul(S.dx, S.m)); V = add(V, mul(S.v, S.m)); y += S.x[1] * S.m; }); const m = A.S.reduce((t, S) => t + S.m, 0); return {D: mul(D, 1 / m), V: mul(V, 1 / m), y: y / m, m}; }
  function balance(A, f, sim) { if (A.o.hold) return; const t = f * DT, bal = A.o.balance === undefined ? 1 : A.o.balance, C = com(A), hips = A.S[A.b.by.Hips], h = A.b.hipY; A.C = C;
    A.S.forEach(S => { S.relax = Math.max(0, S.relax - DT / (.32 + .75 * (S.hurt || 0))); if (!S.relax && S.hurt) S.hurt = Math.max(0, S.hurt - DT / .5); });   // the harder the hit, the longer until the muscles have it back
    if (A.st === 'up' || A.st === 'step') { const w0 = Math.sqrt(G / Math.max(.5, h * 1.06)), xi = [C.D[0] + C.V[0] / w0, C.D[2] + C.V[2] / w0], r = Math.hypot(xi[0], xi[1]);
      /* pushed: the legs give (feet stay planted or step, they must not yank the body back) */
      A.give = Math.max(clamp((r - .02) / .1, 0, 1), (A.give || 0) - DT / .3);
      /* the feet's reach that way: half the stance + the foot itself */
      const L = A.feet.LeftFoot, R = A.feet.RightFoot; let sup = .1; if (L && R && r > 1e-6) { const u = [xi[0] / r, xi[1] / r], a = A.S[L.i].T, b = A.S[R.i].T; sup = .07 + .5 * Math.abs((a[0] - b[0]) * u[0] + (a[2] - b[2]) * u[1]); }
      sup *= .6 + .4 * bal; const tilt = 2 * Math.acos(clamp(Math.abs(hips.dq[3]), 0, 1)), chest = A.S[A.b.by.Spine2 !== undefined ? A.b.by.Spine2 : A.b.by.Hips], ct = 2 * Math.acos(clamp(Math.abs(chest.dq[3]), 0, 1));
      const go1 = A.a.C.busy && A.a.C.busy[Math.min(f, A.n - 1)] ? 1.6 : 1, lim = (.57 * bal + .05) * (h / .95) * go1;   // mid-move = braced: harder to knock over
      const kept = A.pinOn && A.pins.some(P => P.on && !limbOf(P)), lim2 = lim * (A.pinOn ? 1.5 : 1);   // held by the trunk: it cannot go down
      if (A.o.fall !== 'never' && !kept && (r > lim2 || tilt > .95 * (.5 + .5 * bal) * go1 || ct > 1.35 * go1)) { fall(A, f, sim); return; }
      if (r > sup && A.stepT <= t + 1e-6 || r > sup && A.stepT === undefined) {   // catch the body: both feet to under where it is going, the one on that side first
        const go = clamp(r, .12, .5) / r, d = [xi[0] * go, xi[1] * go], to = [A.ancT[0] + d[0], A.ancT[1] + d[1]]; A.ancT = to; const fs = [L, R].filter(Boolean);
        fs.sort((p, q) => { const a = A.S[p.i].T, b = A.S[q.i].T; return (b[0] - a[0]) * d[0] + (b[2] - a[2]) * d[1]; }); if (Math.abs((A.S[fs[0].i].T[0] - (fs[1] ? A.S[fs[1].i].T[0] : 0)) * d[0]) < .02 && A.lastFoot === fs[0]) fs.reverse(); A.lastFoot = fs[0];
        fs.forEach((F, i) => { F.from = F.a.slice(); F.to = to.slice(); F.t0 = t + i * .17; F.d = .24; }); A.stepT = t + .3; A.st = 'step'; A.moved = true; }
      if (A.st === 'step' && t > A.stepT + .15 && r < .03) A.st = 'up';
      /* the whole body's place glides to the new spot; what it moves now is taken off the deviation (nothing jumps) */
      const k = 1 - Math.exp(-DT * 5.5), ax = (A.ancT[0] - A.anc[0]) * k, az = (A.ancT[1] - A.anc[1]) * k; A.dAnc = [ax, az]; }
    else if (A.st === 'fall' || A.st === 'down') { A.dAnc = [0, 0]; const sp = Math.max(...A.S.map(S => len(S.v))); if (A.st === 'fall' && f - A.fallF > 40 && (sp < .6 || f - A.fallF > 170)) { A.st = 'down'; A.downF = f; }
      if (A.st === 'down' && A.o.after === 'up' && A.o.getup && f - A.downF > 24) rise(A, f); }
    else if (A.st === 'rise') { A.dAnc = [0, 0]; if (A.play) { A.tone = Math.min(1, (f - A.playF) / 30); if (f - A.playF >= A.o.getup.n - 1) backToClip(A, f); } else { A.tone = Math.min(1, .3 + (f - A.backF) / 35); if (f - A.backF > 50) A.st = 'up'; } } }
  function fall(A, f, sim) { A.st = 'fall'; A.fallF = f; A.moved = true; sim.events.push({kind: 'fall', f, t: f * DT, a: A.a.id}); freeze(A); }
  /* the target stands still (as posed now); each part keeps its real speed */
  function freeze(A) { A.frozen = true; A.S.forEach(S => { S.v = add(S.v, S.vT); S.om = add(S.om, S.wT); S.vT = [0, 0, 0]; S.wT = [0, 0, 0]; }); A.X0 = A.X1 = A.S.map(S => ({p: sub(S.T, rot(S.Tq, S.c)), q: S.Tq.slice()})); A.shift = true; A.dAnc = [0, 0]; }
  function rise(A, f) { const g = A.o.getup, hips = A.S[A.b.by.Hips], head = A.S[A.b.by.Head]; A.st = 'rise'; A.frozen = false; A.play = g; A.playF = f; A.playX = {q: [0, 0, 0, 1], p: [0, 0, 0]}; A.tone = 0; A.shift = false;
    const X = targets(A, f), d0 = sub(X[head.i].p, X[hips.i].p), d1 = sub(head.x, hips.x), yaw = Math.atan2(d1[0], d1[2]) - Math.atan2(d0[0], d0[2]); A.playX.q = [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)]; const p = rot(A.playX.q, X[hips.i].p); A.playX.p = [hips.x[0] - p[0], 0, hips.x[2] - p[2]];
    A.X1 = targets(A, f); A.X0 = A.X1; A.anc = [0, 0]; A.ancT = [0, 0]; retake(A); }
  const facing = S => { const v = rot(S.q, irot(S.s.q0, [0, 0, 1])); return Math.atan2(v[0], v[2]); };
  function backToClip(A, f) { const hips = A.S[A.b.by.Hips]; A.play = null; A.playF = 0; A.backF = f; A.tone = .3; A.clipX = null; A.anc = [0, 0]; A.ancT = [0, 0];
    /* it carries on from where, and facing the way, it got up */
    let X = targets(A, f)[hips.i]; const yaw = facing(hips) - facing({s: hips.s, q: X.q}), q = [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)], p = rot(q, X.p), hx = sub(hips.x, rot(hips.q, hips.c)); A.clipX = {q, p: [hx[0] - p[0], 0, hx[2] - p[2]]};
    for (const n in A.feet) Object.assign(A.feet[n], {a: [0, 0], from: [0, 0], to: [0, 0], t0: -1}); A.X1 = targets(A, f); A.X0 = A.X1; retake(A); }
  /* the target changed under the body: the deviation is what is left between them */
  function retake(A) { A.S.forEach((S, i) => { const X = A.X1[i]; setT(S, add(X.p, [A.anc[0], 0, A.anc[1]]), X.q); S.dx = sub(S.x, S.T); S.dq = qn(qmul(S.q, conj(S.Tq))); if (S.dq[3] < 0) S.dq = S.dq.map(v => -v); S.v = [0, 0, 0]; S.om = [0, 0, 0]; }); A.dead = false; }
  /* the last trace of a push -> exactly the clip again */
  function settle(A) { if (A.pinOn) return; if (A.dead || A.frozen) return; let m = 0; A.S.forEach(S => { m = Math.max(m, len(S.dx) * 4, len(S.v), len(qlog(S.dq)), len(S.om) * .3); }); const still = Math.hypot(A.ancT[0] - A.anc[0], A.ancT[1] - A.anc[1]) < .002;
    if (m < .012 && still && !A.touch) { A.dead = true; A.S.forEach(S => { S.dx = [0, 0, 0]; S.dq = [0, 0, 0, 1]; S.v = [0, 0, 0]; S.om = [0, 0, 0]; S.x = S.T.slice(); S.q = S.Tq.slice(); }); } A.touch = false; }

  /* ------------------------------------------------ contacts */
  /* shapes that can meet this frame: every pair of parts of different actors whose bounding balls come near */
  Sim.prototype.broad = function () { const out = [], A = this.A; for (let i = 0; i < A.length; i++) for (let j = 0; j < A.length; j++) { if (i === j) continue; const a = A[i], b = A[j]; if (a.o.ghost || b.o.ghost) continue;
        a.S.forEach((Sa, ia) => { const mv = len(sub(a.X1[ia].p, a.X0[ia].p)); const ca = add(Sa.x, [0, 0, 0]);
          b.S.forEach((Sb, ib) => { const d = len(sub(ca, Sb.x)), pad = .06 + mv + len(sub(b.X1[ib].p, b.X0[ib].p)) + (len(Sa.v) + len(Sb.v)) * DT; if (d < Sa.s.rad + Sb.s.rad + pad + len(sub(Sa.c, Sa.s.c))) out.push({a, b, Sa, Sb, wp: null});
            a.b.wps.forEach(w => { if (w.seg === ia && d < len(sub(w.c, Sa.c)) + w.len / 2 + Sb.s.rad + pad) out.push({a, b, Sa, Sb, wp: w}); }); }); });
        if (i < j) a.b.wps.forEach(wa => b.b.wps.forEach(wb => out.push({a, b, Sa: a.S[wa.seg], Sb: b.S[wb.seg], wp: wa, wq: wb}))); }
    this.cand = out; };
  const KW = 160000, D1 = {d: 0, n: null, f: 0};
  function softOf(S, f, sf) { const soft = clamp(f, 0, 1); return {k: 1 / ((1 - soft) / S.kc + soft * Math.pow(sf, 1.3) / 2300), t: S.th * (1 - soft) + soft * .065 * Math.min(2, sf)}; }
  /* the contacts of one substep: one per pair (the depth-weighted middle of the skin points inside the other) */
  Sim.prototype.contacts = function () { const out = []; this.cand.forEach(c => { const a = c.Sa, b = c.Sb; if (!a.w && !a.wi && !b.w && !b.wi) return; let ct = null;
      if (c.wq) ct = wpwp(c); else { const pa = sub(a.x, rot(a.q, a.c)), pb = sub(b.x, rot(b.q, b.c)), P2 = c.wp ? c.wp.pts : a.pts || a.s.pts; let W = 0, r = [0, 0, 0], n = [0, 0, 0], D = 0, fa = 0, fb = 0, cnt = 0;
        const q = qmul(conj(b.q), a.q), o = irot(b.q, sub(pa, pb)), hand = bare(b.s.n) === 'Hand' && b.hc;
        const e = q2m(q), bs = b.s, ax = bs.ax, lo = bs.h0, hi = bs.h1, R2 = bs.rmax * bs.rmax, l = [0, 0, 0];
        for (let i = 0; i < P2.length; i++) { const pl = P2[i].l; l[0] = e[0] * pl[0] + e[1] * pl[1] + e[2] * pl[2] + o[0]; l[1] = e[3] * pl[0] + e[4] * pl[1] + e[5] * pl[2] + o[1]; l[2] = e[6] * pl[0] + e[7] * pl[1] + e[8] * pl[2] + o[2]; let hit;
          if (!hand) { const h = l[0] * ax[0] + l[1] * ax[1] + l[2] * ax[2]; if (h < lo || h > hi || l[0] * l[0] + l[1] * l[1] + l[2] * l[2] - h * h > R2) continue; } if (hand) { const v = sub(l, b.hc), d = len(v); hit = d < .048; if (hit) { D1.d = .048 - d; D1.n = mul(v, 1 / (d || 1)); D1.f = 0; } } else hit = mapDepth(b.s, l, 0, D1);
          if (!hit || D1.d <= 0) continue; const d = D1.d, w = d * d; cnt++; W += w; r = add(r, mul(P2[i].l, w)); n = add(n, mul(D1.n, w)); fa += P2[i].f * w; fb += D1.f * w; if (d > D) D = d; }
        if (W > 0) { r = mul(r, 1 / W); n = unit(rot(b.q, n)); ct = {ra: sub(rot(a.q, r), rot(a.q, a.c)), n, d: D, fa: fa / W, fb: fb / W, cnt}; ct.p = add(a.x, ct.ra); ct.rb = sub(ct.p, b.x); } }
      const key = c; if (!ct) { if (c.last) c.last = null; return; }
      /* a fast limb that got past the middle must come out the way it went in, not through the back */
      const mem = this.mem || (this.mem = new Map()), id = c.a.a.id + a.i + (c.wp ? c.wp.side : '') + '>' + c.b.a.id + b.i, m = mem.get(id);
      const v = sub(velAt(a, ct.ra), velAt(b, ct.rb)); if (m && this.f - m.f <= 2) { if (dot(m.n, ct.n) < .25) { ct.n = m.n; ct.d = Math.max(ct.d, m.d); } } else if (dot(v, ct.n) > 1.5 && !c.wq) { ct.n = unit(mul(v, -1)); }
      mem.set(id, {n: unit(add(mul(m && this.f - m.f <= 2 ? m.n : ct.n, .85), mul(ct.n, .15))), d: ct.d, f: this.f, born: ct.born = m && this.f - m.f <= 8 ? m.born : this.f, in: ct.in = Math.max(-dot(v, ct.n), m && this.f - m.f <= 8 ? m.in : 0)}); ct.v = v; ct.fresh = !m || this.f - m.f > 8;
      const sa = c.wp ? {k: KW, t: .001} : softOf(a, ct.fa, a.sf), sb = c.wq ? {k: KW, t: .001} : softOf(b, ct.fb, b.sf), cut = c.wp && !c.wq && c.a.o.weapon === 'cut';
      const th = sa.t + sb.t, q2 = ct.d / th; let k = 1 / (1 / sa.k + 1 / sb.k); k *= 1 + 4 * q2 * q2; if (cut) k *= .04; ct.k = Math.min(k, 9e5) * (c.wp ? 1 : .6); ct.cut = cut; ct.c = c; ct.L = 0; ct.id = id; out.push(ct); c.a.touch = c.b.touch = true; c.a.dead = c.b.dead = false; });
    return out; };
  function wpwp(c) { const S = c.Sa, T = c.Sb, w = (X, W, p) => add(sub(X.x, rot(X.q, X.c)), rot(X.q, p)), a0 = w(S, 0, c.wp.a), a1 = w(S, 0, c.wp.b), b0 = w(T, 0, c.wq.a), b1 = w(T, 0, c.wq.b), d1 = sub(a1, a0), d2 = sub(b1, b0), r = sub(a0, b0), a = dot(d1, d1), e = dot(d2, d2), f = dot(d2, r), cc = dot(d1, r), b = dot(d1, d2), den = a * e - b * b;
    let s = den > 1e-9 ? clamp((b * f - cc * e) / den, 0, 1) : .5, t = (b * s + f) / e; if (t < 0) { t = 0; s = clamp(-cc / a, 0, 1); } else if (t > 1) { t = 1; s = clamp((b - cc) / a, 0, 1); }
    const p = add(a0, mul(d1, s)), q = add(b0, mul(d2, t)), v = sub(p, q), D = len(v), R = c.wp.r + c.wq.r + .012; if (D > R) return null; let n = D > 1e-5 ? mul(v, 1 / D) : unit(cross(d1, d2)); return {ra: sub(p, S.x), rb: sub(q, T.x), p, n, d: R - D, fa: 0, fb: 0, cnt: 1}; }
  const velAt = (S, r) => add(add(S.v, S.vT), cross(add(S.om, S.wT), r));

  /* ------------------------------------------------ one substep */
  /* a part on an anchor (S.pv) has no way to move but turning about that spot: pushes work on it as a lever from there */
  function pushP(S, r, p) { if (S.pv) { if (S.wi) turn(S, mul(cross(add(r, rot(S.q, S.c)), p), S.wi)); return; } if (!S.w) return; S.x = add(S.x, mul(p, S.w)); turn(S, mul(cross(r, p), S.wi)); }
  function turn(S, w) { const q = S.q; S.q = qn([q[0] + .5 * (w[0] * q[3] + w[1] * q[2] - w[2] * q[1]), q[1] + .5 * (w[1] * q[3] + w[2] * q[0] - w[0] * q[2]), q[2] + .5 * (w[2] * q[3] + w[0] * q[1] - w[1] * q[0]), q[3] - .5 * (w[0] * q[0] + w[1] * q[1] + w[2] * q[2])]); if (S.pv) held(S); }
  const winv = (S, r, n) => { if (S.pv) { const c = cross(add(r, rot(S.q, S.c)), n); return S.wi * dot(c, c); } const c = cross(r, n); return S.w + S.wi * dot(c, c); };
  Sim.prototype.sub = function (u, on, f0) { const h = H, W = this.W, t = (f0 + u) * DT;
    this.A.forEach(A => { if (A.pins.length) pinStep(A, t); const e = A.tAnc; if (A.pinOn && e && (e[0] || e[1])) { A.anc[0] += e[0] / SUB; A.anc[1] += e[1] / SUB; A.ancT = [A.ancT[0] + e[0] / SUB, A.ancT[1] + e[1] / SUB]; for (const n in A.feet) ['a', 'from', 'to'].forEach(k => { const v = A.feet[n][k]; A.feet[n][k] = [v[0] + e[0] / SUB, v[1] + e[1] / SUB]; }); }
      const d = A.dAnc || [0, 0]; if (d[0] || d[1]) { A.anc[0] += d[0] / SUB; A.anc[1] += d[1] / SUB; }
      const up = A.st === 'up' || A.st === 'step', soft = A.st === 'fall' || A.st === 'down', bal = A.o.balance === undefined ? 1 : A.o.balance, C = A.C;
      A.S.forEach((S, i) => { const T0 = S.T, Q0 = S.Tq; if (!A.frozen) { const p = lerp3(A.X0[i].p, A.X1[i].p, u), q = nlerp(A.X0[i].q, A.X1[i].q, u); setT(S, [p[0] + A.anc[0], p[1], p[2] + A.anc[1]], q); const dA = [d[0] / SUB, 0, d[1] / SUB];
            S.vT = mul(sub(sub(S.T, T0), dA), 1 / h); S.wT = mul(qlog(qmul(S.Tq, conj(Q0))), 1 / h); if (d[0] || d[1]) S.dx = sub(S.dx, dA); }
        S.dx0 = S.dx; S.dq0 = S.dq; if (A.dead) { S.x = S.T.slice(); S.q = S.Tq.slice(); return; }
        let a = [0, 0, 0]; if (up && S.w) { const w = 4.8 * (.55 + .45 * bal), z = A.st === 'step' ? 2.4 : 1.3; a = [-w * w * C.D[0] - z * w * C.V[0], -260 * C.D[1] - 26 * C.V[1], -w * w * C.D[2] - z * w * C.V[2]]; /* feet on the ground can only brake so hard: a little standing, more once a step catches it */ const most = (A.st === 'step' ? 4.5 : 3) * (.4 + .6 * bal), l = Math.hypot(a[0], a[2]); if (l > most) { a[0] *= most / l; a[2] *= most / l; } }
        else if (soft && S.w) a = [0, -W.gravity || -G, 0]; else if (A.st === 'rise' && S.w) { const k = 90 * A.tone; a = add(mul(S.dx, -k), mul(S.v, -2 * Math.sqrt(k + 4))); }
        S.v = add(S.v, mul(a, h)); const cl = Math.exp(-h * (soft ? .4 : 1.6)), /* thrown freely, brought back slowly */ ca = Math.exp(-h * (soft ? 2.5 : 7 + (S.hurt && dot(S.dq, S.om) < 0 ? 60 * S.hurt : 0))); S.v = mul(S.v, cl); S.om = mul(S.om, ca);
        S.dx = add(S.dx, mul(S.v, h)); S.dq = qn(qmul(qexp(mul(S.om, h)), S.dq)); S.x = add(S.T, S.dx); S.q = qn(qmul(S.dq, S.Tq)); if (S.pv) held(S); }); });
    const CT = on ? this.contacts() : [];
    for (let it = 0; it < 3; it++) { this.A.forEach(A => { if (A.dead) return; this.joints(A, it, t); if (A.pinOn) for (let k = 0; k < 3; k++) this.joints(A, 1, t, k !== 1); });
      CT.forEach(c => { const a = c.c.Sa, b = c.c.Sb; if (it) { const p = add(a.x, add([0, 0, 0], c.ra)); c.dNow = c.d - dot(sub(sub(a.x, c.ax0), sub(b.x, c.bx0)), c.n); } else { c.ax0 = a.x.slice(); c.bx0 = b.x.slice(); c.dNow = c.d; }
        const w = winv(a, c.ra, c.n) + winv(b, c.rb, c.n), al = 1 / (c.k * h * h); const most = c.born < 2 && c.in < 1.5 ? .0016 : (c.in + 1) * h + al * c.L; if (c.dNow > most) c.dNow = most; let dl = (c.dNow - al * c.L) / (w + al); /* bodies placed inside each other part gently; a hit never gives back more speed than it brought */ if (c.L + dl < 0) dl = -c.L; c.L += dl; const p = mul(c.n, dl); pushP(a, c.ra, p); pushP(b, c.rb, mul(p, -1)); }); }
    this.A.forEach(A => { if (!A.dead && !(A.pinOn && A.pins.some(P => P.on && /Head|Neck/.test(P.S.s.n)))) neckStop(A); });
    this.A.forEach(A => { if (A.dead) return; A.S.forEach(S => { S.dx = sub(S.x, S.T); S.v = mul(sub(S.dx, S.dx0), 1 / h); S.dq = qn(qmul(S.q, conj(S.Tq))); if (S.dq[3] < 0) S.dq = S.dq.map(v => -v); S.om = mul(qlog(qmul(S.dq, conj(S.dq0))), 1 / h);
        const s = len(S.v), o = len(S.om); if (s > 30) S.v = mul(S.v, 30 / s); if (o > 45) S.om = mul(S.om, 45 / o); }); });
    CT.forEach(c => { if (c.L <= 0) return; const a = c.c.Sa, b = c.c.Sb, v = sub(velAt(a, c.ra), velAt(b, c.rb)), vn = dot(v, c.n), vt = sub(v, mul(c.n, vn)), s = len(vt), J = c.L / h; let imp = [0, 0, 0];
      if (s > 1e-4) { const w = winv(a, c.ra, mul(vt, 1 / s)) + winv(b, c.rb, mul(vt, 1 / s)), j = Math.min((c.cut ? .1 : slide(c) ? .06 : W.friction) * J, s / w); imp = mul(vt, -j / s); }
      /* flesh gives back only part of what it took in: never thrown apart faster than the bounce allows (bodies that start inside each other part gently) */
      const wn = winv(a, c.ra, c.n) + winv(b, c.rb, c.n), cap = Math.max(.7, W.bounce * 1.6 * c.in) + (c.hit && W.strength > 1 ? 30 : 0), take = vn > cap ? vn - cap * .9 : vn > 0 ? vn * (1 - W.bounce) * .22 : vn * .05; imp = add(imp, mul(c.n, -take / wn)); kick(a, c.ra, imp); kick(b, c.rb, mul(imp, -1));
      this.note(c, J, f0 + u);
      /* Impact strength past 1 = the hit lands that much harder on the one being hit (the slower side) */
      if (W.strength !== 1 && c.hit) { const ex = (W.strength - 1) * J, bIsHit = c.hit.b === c.c.b.a.id; if (bIsHit) kick(b, c.rb, mul(c.n, -ex)); else kick(a, c.ra, mul(c.n, ex)); } }); };
  /* a fallen body slides off whoever is still standing instead of hanging on them */
  const down = A => A.st === 'fall' || A.st === 'down', slide = c => down(c.c.a) !== down(c.c.b);
  const kick = (S, r, p) => { if (S.pv) { if (S.wi) { const l = rot(S.q, S.c), o = mul(cross(add(r, l), p), S.wi); S.om = add(S.om, o); S.v = add(S.v, cross(o, l)); } return; } if (!S.w) return; S.v = add(S.v, mul(p, S.w)); S.om = add(S.om, mul(cross(r, p), S.wi)); };

  Sim.prototype.joints = function (A, it, t, back) { const h2 = H * H, up = A.st === 'up' || A.st === 'step', soft = A.st === 'fall' || A.st === 'down', rise = A.st === 'rise', S = A.S;
    for (let j = 0; j < S.length; j++) { const c = S[back ? S.length - 1 - j : j], pi = c.s.par; if (pi < 0) { if (up || rise) { const e = qlog(c.dq = qn(qmul(c.q, conj(c.Tq)))), l = len(e); if (l > 1e-7 && c.wi) { const k = (rise ? 500 * A.tone + 5 : 900 * (1 - .6 * c.relax)) * A.M / 70, al = 1 / (k * h2); turn(c, mul(e, -c.wi / (c.wi + al))); } } continue; }
      const p = S[pi];
      /* muscle: turn toward the clip's own bend; a slack one (just hit, fallen) gives */
      const want = qmul(p.q, qmul(conj(p.Tq), c.Tq)), e = qlog(qmul(c.q, conj(want))), l = len(e);
      if (l > 1e-7) { const k = c.k * (A.pinOn ? c.loose : 1) * (up && A.give && /Leg$|Foot$/.test(c.s.n) ? 1 - .94 * A.give : 1) * (soft ? .035 : rise ? .05 + .95 * A.tone : .12 + .88 * (1 - c.relax) * (1 - (c.hurt || 0) * c.relax)), al = 1 / (Math.max(k, .5) * h2), w = c.wi + p.wi; if (w > 0) { let g = 1 / (w + al); const lim = A.pinOn && c.loose < 1 ? c.lim * 1.7 : c.lim; if (l > lim) { /* at the end of its bend a joint stops, it does not spring back */ const stop = soft || !c.hurt ? .5 * (l - lim) : Math.min(l - lim, Math.max(0, l - (c.lp || 0)) + .004); g = Math.max(g, stop / l / w); } turn(c, mul(e, -c.wi * g)); turn(p, mul(e, p.wi * g)); if (it === 2) c.lp = l; } }
      if ((soft || A.pinOn && c.loose < 1 || up && A.give > .1 && /Leg$/.test(c.s.n)) && /(Leg|ForeArm)$/.test(c.s.n) && !/UpLeg/.test(c.s.n)) hinge(A, p, c);
      /* joint: the child's own root stays where the clip has it on the parent */
      const jT = sub(c.T, rot(c.Tq, c.c)), rp = rot(p.q, irot(p.Tq, sub(jT, p.T))), rc = rot(c.q, mul(c.c, -1)), d = sub(add(c.x, rc), add(p.x, rp)), dl = len(d); if (dl > 1e-9) { const n = mul(d, 1 / dl), w = winv(c, rc, n) + winv(p, rp, n); if (w > 0) { const q = mul(n, dl / w); pushP(c, rc, mul(q, -1)); pushP(p, rp, q); } } }
    if (up) for (const n in A.feet) { const F = A.feet[n], f = S[F.i]; if (F.t0 !== undefined && F.t0 >= 0) { const v = clamp((t - F.t0) / F.d, 0, 1), s = smooth(v); F.a = [F.from[0] + (F.to[0] - F.from[0]) * s, F.from[1] + (F.to[1] - F.from[1]) * s]; F.lift = Math.sin(v * Math.PI) * Math.min(.13, .05 + .2 * Math.hypot(F.to[0] - F.from[0], F.to[1] - F.from[1])); if (v >= 1) F.t0 = -1; }
        /* a planted foot stays where it stands; in the air it is only led */
        const tx = [f.T[0] - A.anc[0] + F.a[0], f.T[1] + F.lift, f.T[2] - A.anc[1] + F.a[1]], d = sub(f.x, tx), l = len(d); if (l > 1e-8 && f.w) { const al = 1 / (40000 * A.M / 70 * h2), w = f.w; /* an anchor out of the legs' reach lifts the feet instead of stretching the legs */ let g = 1 / (w + al); if (A.pinOn) g = Math.min(g, 25 * A.M * h2 / l); pushP(f, [0, 0, 0], mul(d, -g)); }
        const e = qlog(qmul(f.q, conj(f.Tq))); if (len(e) > 1e-7 && f.wi) turn(f, mul(e, -f.wi / (f.wi + 1 / (500 * A.M / 70 * h2)))); }
    /* the floor: no part below it (or below where the clip itself has it) */
    if (it === 0) for (let i = 0; i < S.length; i++) { const c = S[i], pts = [[c.s.h0, 1], [c.s.h1, 1]]; if (!c.w || c.x[1] > c.s.rad + .1) continue; const o = sub(c.x, rot(c.q, c.c)), oT = sub(c.T, rot(c.Tq, c.c)), P2 = c.pts || c.s.pts; let low = 0, lp = null, sum = 0, m = [0, 0, 0];
        for (let k = 0; k < P2.length; k += 2) { const r = rot(c.q, P2[k].l), y = o[1] + r[1]; if (y >= 0) continue; const y0 = soft || rise ? 0 : Math.min(0, oT[1] + rot(c.Tq, P2[k].l)[1]), d = y0 - y; if (d > 0) { sum += d; m = add(m, mul(add(r, sub(o, c.x)), d)); if (d > low) low = d; } }
        if (low > 0) { const r = mul(m, 1 / sum), n = [0, 1, 0], w = winv(c, r, n), al = 1 / (90000 * h2); pushP(c, r, mul(n, low / (w + al)));
          const v = add(add(c.v, c.vT), cross(c.om, r)), fr = Math.min(1, .22); if (soft) { const s = mul([v[0], 0, v[2]], -H * fr); pushP(c, r, mul(s, 1 / w)); } } } };
  /* the neck's end stop is firm: past it the blow moves the chest, not the head. The angle is head against chest, over what the clip itself bends */
  const NECK = .8; function neckStop(A) { const h = A.S[A.b.by.Head], n = A.S[A.b.by.Neck], p = A.S[A.b.by.Spine2 !== undefined ? A.b.by.Spine2 : A.b.by.Hips]; if (!h || !p || !h.wi) return;
    const e = qlog(qmul(h.q, conj(qmul(p.q, qmul(conj(p.Tq), h.Tq))))), l = len(e); if (l <= NECK) return; const over = mul(e, -(l - NECK) / l), w = h.wi + p.wi, a = h.wi / w; [[h, a], n && [n, a * .5], [p, a - 1]].forEach(x => { if (!x) return; const q = qexp(mul(over, x[1])); x[0].q = qn(qmul(q, x[0].q)); });
    /* back onto their joints */
    [n, h].forEach(c => { if (!c || c.s.par < 0) return; const b = A.S[c.s.par], jT = sub(c.T, rot(c.Tq, c.c)), j = add(b.x, rot(b.q, irot(b.Tq, sub(jT, b.T)))); c.x = add(j, rot(c.q, c.c)); }); }
  /* knees and elbows never bend backward (a fallen body only: a clip's own bend is the animator's) */
  function hinge(A, p, c) { const knee = /Leg$/.test(c.s.n), s0 = p.s, s1 = c.s; if (!c.hx) { const u = rot(s0.q0, s0.ax); c.hx = irot(s0.q0, knee ? [1, 0, 0] : unit(cross(u, [0, 0, 1]))); }
    const ax = rot(p.q, c.hx), a = rot(p.q, s0.ax), b = rot(c.q, s1.ax), an = Math.atan2(dot(cross(a, b), ax), dot(a, b)); let e = 0; if (an < -.03) e = an + .03; else if (an > 2.5) e = an - 2.5; if (!e) return; const w = c.wi + p.wi; if (w <= 0) return; turn(c, mul(ax, -e * .6 * c.wi / w)); turn(p, mul(ax, e * .6 * p.wi / w)); }

  /* ------------------------------------------------ what happened: the impact list */
  Sim.prototype.note = function (c, J, f) { const A = c.c.a, B = c.c.b, a = c.c.Sa, b = c.c.Sb, pair = A.a.id < B.a.id ? [A, a, c.c.wp, B, b, c.c.wq] : [B, b, c.c.wq, A, a, c.c.wp];
    const key = pair[0].a.id + (pair[2] ? 'w' + pair[2].side : limb(pair[1].s.n)) + '|' + pair[3].a.id + (pair[5] ? 'w' + pair[5].side : limb(pair[4].s.n)); let e = this.live.get(key);
    if (!e || f - e.fl > 9) { const va = Math.abs(dot(velAt(a, c.ra), c.n)), vb = Math.abs(dot(velAt(b, c.rb), c.n)), first = Math.abs(dot(c.v, c.n)), aHits = !!c.c.wp && !c.c.wq || va >= vb, X = aHits ? [A, a, c.c.wp, B, b, c.c.wq] : [B, b, c.c.wq, A, a, c.c.wp];
      e = {kind: 'hit', f: Math.round(f), t: f * DT, a: X[0].a.id, pa: X[1].s.n, wa: !!X[2], b: X[3].a.id, pb: X[4].s.n, wb: !!X[5], v: first, J: 0, F: 0, d: 0, p: c.p, soft: 0, n: aHits ? mul(c.n, -1) : c.n, sh: X === undefined}; this.live.set(key, e); this.events.push(e); }
    e.fl = f; e.T = (e.T || 0) + J; if (f - e.f < 9) e.J += J; e.F = Math.max(e.F, J / H); if (c.d > e.d) { e.d = c.d; const ka = c.c.wp ? KW : softOf(a, c.fa, a.sf).k, kb = c.c.wq ? KW : softOf(b, c.fb, b.sf).k, sb = (1 / kb) / (1 / ka + 1 / kb); e.dent = e.b === B.a.id ? sb : 1 - sb; } e.v = Math.max(e.v, f - e.f < 2 ? Math.abs(dot(c.v, c.n)) : 0); c.hit = f - e.f < 5 ? e : null;
    /* a part that takes a hit goes slack for a moment, and its neighbours a bit */
    [[a, A], [b, B]].forEach(([S, X]) => { const dv = J / S.m, hit = X.a.id === e.b, hurt = (P, u) => { if (hit) P.hurt = clamp((P.hurt || 0) + dv * u, 0, 1); }; hurt(S, .1); X.S.forEach(k => { if (k.i === S.s.par || k.s.par === S.i) hurt(k, .06); }); S.relax = clamp(S.relax + dv * (hit ? .2 : .09), 0, hit ? 1 : .7); const p = S.s.par; if (p >= 0) X.S[p].relax = clamp(X.S[p].relax + dv * (hit ? .1 : .05), 0, .9); X.S.forEach(k => { if (k.s.par === S.i) k.relax = clamp(k.relax + dv * (hit ? .1 : .05), 0, .9); }); }); };
  const limb = n => { const b = bare(n); return /Arm|Hand|Shoulder/.test(b) ? n[0] + 'arm' : /Leg|Foot/.test(b) ? n[0] + 'leg' : /Head|Neck/.test(b) ? 'head' : 'body'; };
  Sim.prototype.closeEvents = function () {};
  /* hits worth listing: a real push, or a hard first touch */
  Sim.prototype.hits = function () { return this.events.filter(e => e.kind !== 'hit' || e.J > .6 && e.v > .25 || e.T > 12).sort((x, y) => x.t - y.t); };

  /* ------------------------------------------------ playback: a solved frame on the skeleton (f may be between frames) */
  function applyFrame(sim, i, f) { const A = sim.A[i], ch = A.b.ch, o = A.out, k = A.S.length, f0 = clamp(Math.floor(f), 0, sim.f), f1 = Math.min(f0 + 1, sim.f), u = f - f0; const C = A.a.C, nb = C.bones.length, c0 = Math.min(f0, C.n - 1), c1 = Math.min(f1, C.n - 1);
    for (let j = 0; j < nb; j++) { const a = (c0 * nb + j) * 4, b = (c1 * nb + j) * 4; C.bones[j].quaternion.fromArray(nlerp([C.q[a], C.q[a + 1], C.q[a + 2], C.q[a + 3]], [C.q[b], C.q[b + 1], C.q[b + 2], C.q[b + 3]], u)); }
    const hb = ch.bones.Hips; hb.position.set(...lerp3([C.hips[c0 * 3], C.hips[c0 * 3 + 1], C.hips[c0 * 3 + 2]], [C.hips[c1 * 3], C.hips[c1 * 3 + 1], C.hips[c1 * 3 + 2]], u)); ch.root.updateMatrixWorld(true);
    if (o.dev[f0] === 0 && o.dev[f1] === 0) return;
    TV.set(...lerp3([o.hip[f0 * 3], o.hip[f0 * 3 + 1], o.hip[f0 * 3 + 2]], [o.hip[f1 * 3], o.hip[f1 * 3 + 1], o.hip[f1 * 3 + 2]], u)); hb.position.copy(hb.parent.worldToLocal(TV));
    A.S.forEach((S, j) => { const a = (f0 * k + j) * 4, b = (f1 * k + j) * 4, q = nlerp([o.q[a], o.q[a + 1], o.q[a + 2], o.q[a + 3]], [o.q[b], o.q[b + 1], o.q[b + 2], o.q[b + 3]], u), bone = S.s.bone; bone.parent.updateWorldMatrix(true, false); bone.parent.matrixWorld.decompose(TV, TQ, TS); bone.quaternion.copy(TQ.invert().multiply(new THREE.Quaternion().fromArray(q))); bone.updateMatrix(); bone.matrixWorld.multiplyMatrices(bone.parent.matrixWorld, bone.matrix); });
    ch.root.updateMatrixWorld(true); }
  /* the solved motion as an ordinary clip on the actor's own skeleton (hips from its own spot) */
  function toClip(sim, i, name, fps) { fps = fps || FPS; const A = sim.A[i], ch = A.b.ch, C = A.a.C, st = FPS / fps, n = Math.floor((A.n - 1) / st) + 1, times = [], bones = C.bones.slice(); A.S.forEach(S => { if (bones.indexOf(S.s.bone) < 0) bones.push(S.s.bone); });
    const Q = bones.map(() => []), H2 = []; for (let f = 0; f < n; f++) { applyFrame(sim, i, f * st); times.push(f / fps); bones.forEach((b, j) => { const q = b.quaternion.toArray(), L = Q[j], m = L.length; if (m && L[m - 4] * q[0] + L[m - 3] * q[1] + L[m - 2] * q[2] + L[m - 1] * q[3] < 0) q.forEach((v, k) => { q[k] = -v; }); L.push(...q); }); H2.push(...ch.bones.Hips.position.toArray()); }
    return new THREE.AnimationClip(name, times[times.length - 1], bones.map((b, j) => new THREE.QuaternionKeyframeTrack(b.name + '.quaternion', times, Q[j])).concat([new THREE.VectorKeyframeTrack(ch.bones.Hips.name + '.position', times, H2)])); }

  /* where a move lands: the fastest a hand / foot / knee / elbow / weapon tip travels in frames f0..f1, and the shift of the
     target (m, on the ground) that puts its skin there at that moment. want = the part to hit ('' = the nearest in height) */
  const STRIKERS = ['LeftHand', 'RightHand', 'LeftFoot', 'RightFoot', 'LeftForeArm', 'RightForeArm', 'LeftLeg', 'RightLeg', 'Head'];
  function strike(a, b, want, f0, f1) { const B = a.body, n = a.C.n, Bt = b.body, L = STRIKERS.filter(x => B.by[x] !== undefined).map(x => { const s = B.segs[B.by[x]], w = B.wps.find(w => w.seg === B.by[x]); return {x, s, w, l: w ? add(w.a, mul(sub(w.b, w.a), .75)) : /Hand|Foot|Head/.test(x) ? s.c : [0, 0, 0], k: w ? 1.15 : x === 'Head' ? .1 : /ForeArm|Leg/.test(x) ? .7 : 1}; });
    f0 = Math.max(1, f0 || 1); f1 = Math.min(n - 1, f1 || n - 1); const at = f => { poseTarget(B.ch, a.C, f); B.ch.root.updateMatrixWorld(true); weaponsNow(B); const h = frame(B.segs[B.by.Hips]).p; return L.map(k => { const F = frame(k.s); return {p: add(F.p, rot(F.q, k.w ? add(k.w.a, mul(sub(k.w.b, k.w.a), .75)) : k.l)), h}; }); };
    /* the parts it may land on, as they stand half way through */
    poseTarget(Bt.ch, b.C, Math.round((f0 + f1) / 2)); Bt.ch.root.updateMatrixWorld(true); const pick = F => want && Bt.by[want] !== undefined ? F.s.n === want : /^(Hips|Spine|Spine1|Spine2|Head)$/.test(F.s.n), ys = Bt.segs.map(frame).filter(pick).map(F => F.c[1]), bh = frame(Bt.segs[Bt.by.Hips]).p, from = at(f0)[0].h, side = unit([bh[0] - from[0], 0, bh[2] - from[2]]);   // only toward the side the target stands on
    const C = [], hipAt = []; { for (let f = 0; f <= f1; f++) { poseTarget(B.ch, a.C, f); B.ch.root.updateMatrixWorld(true); hipAt.push(frame(B.segs[B.by.Hips]).p); } } let prev = at(f0 - 1); for (let f = f0; f <= f1; f++) { const now = at(f); now.forEach((p, i) => { const v = mul(sub(p.p, prev[i].p), FPS), sp = Math.hypot(v[0], v[2]), out = sub(p.p, p.h), fw = (out[0] * v[0] + out[2] * v[2]) / (sp || 1), dy = Math.max(0, Math.min(...ys.map(y => Math.abs(y - p.p[1]))) - .08);
        const rc = (out[0] * v[0] + out[2] * v[2]) / (sp || 1), sc = fw > 0 ? sp * clamp((rc - .15) / .25, .02, 1) * L[i].k * Math.exp(-dy * dy * 14) * clamp((out[0] * side[0] + out[2] * side[2]) / (Math.hypot(out[0], out[2]) || 1), 0, 1) * clamp(.3 + (v[0] * side[0] + v[2] * side[2]) / (sp || 1), 0, 1) : 0; if (sc > .05) C.push({sc, f, i, p: p.p, v}); }); prev = now; }
    if (!C.length) return null; C.sort((x, y) => y.sc - x.sc);
    const place = best => { poseTarget(Bt.ch, b.C, best.f); Bt.ch.root.updateMatrixWorld(true); let t = null, bd = 1e9; const F0 = Bt.segs.map(frame); F0.filter(pick).forEach(F => { const d = Math.abs(F.c[1] - best.p[1]); if (d < bd) { bd = d; t = F; } });
      const d = unit([best.v[0], 0, best.v[2]]), y = clamp(best.p[1], t.c[1] - .1, t.c[1] + .1), D = {}; let r = 0; for (let q = .5; q > 0; q -= .004) { const w = [t.c[0] - d[0] * q, y, t.c[2] - d[2] * q]; if (mapDepth(t.s, irot(t.q, sub(w, t.p)), 0, D) && D.d > 0) { r = q; break; } }
      const p = sub(best.p, mul(best.v, .6 / FPS)), own = L[best.i].w ? .01 : .045;   // it arrives with some way still to go, not at full stretch
      const R = {f: best.f, part: L[best.i].x, weapon: !!L[best.i].w, target: t.s.n, speed: Math.hypot(...best.v), off: Math.abs(best.p[1] - t.c[1]), dx: p[0] + d[0] * (r + own) - t.c[0], dz: p[2] + d[2] * (r + own) - t.c[2]};
      const h = F0[Bt.by.Hips].p; R.room = 9; for (let f = 0; f <= best.f; f++) R.room = Math.min(R.room, Math.hypot(hipAt[f][0] - h[0] - R.dx, hipAt[f][2] - h[2] - R.dz)); return R; };
    /* the strongest one that leaves the two bodies room to stand */
    let best = null; const tried = []; for (const c of C) { if (best && c.sc < best.k) break; if (tried.some(t => t.i === c.i && Math.abs(t.f - c.f) < 3)) continue; if (tried.push(c) > 40) break; const R = place(c); R.k = c.sc * clamp((R.room - .25) / .3, .02, 1); if (!best || R.k > best.k) best = R; } return best; }

  /* ================================================================== skin dents (drawn at playback) ================ */
  /* Dents(actor body): keeps every collision mesh's resting skin; update(others, dt, jump) presses it where another
     body's skin is inside it, by this skin's share of the softness, raises a rim round it and lets it wobble back. */
  function Dents(body, opt) { this.body = body; this.opt = opt; this.M = bodyMeshes(body.ch).map(o => { const g = o.geometry, n = g.attributes.position.count, segOf = new Int16Array(n), B = o.skeleton.bones, si = g.attributes.skinIndex.array, sw = g.attributes.skinWeight.array, fl = new Float32Array(n), th = new Float32Array(n), dom = new Uint16Array(n);
      const sb = B.map(b => { for (let x = b; x; x = x.parent) if (x.isBone && body.by[rtCanon(x.name)] !== undefined) return body.by[rtCanon(x.name)]; return -1; }), isF = B.map(b => /pec|breast|bust|glute|butt|Swing_(Jiggle|Sag)/i.test(b.name) && !/thigh|leg/i.test(b.name));
      for (let i = 0; i < n; i++) { let bw = -1, f = 0; for (let k = 0; k < 4; k++) { const w = sw[i * 4 + k], j = si[i * 4 + k]; if (w > bw) { bw = w; segOf[i] = sb[j]; dom[i] = j; } if (isF[j]) f += w; if (sb[j] >= 0) th[i] += w * body.segs[sb[j]].k[4]; } fl[i] = Math.min(1, f * 1.4); }
      return Object.assign(SkinDent.skin(g), {o, segOf, dom, fl, th, v: new Float32Array(n * 3)}); }); this.any = false; }
  /* back to the resting skin (before the flesh physics runs, before a rebuild) */
  Dents.prototype.lift = function () { this.M.forEach(m => { const p = m.g.attributes.position, q = m.g.attributes.normal; if (SkinDent.lift(m, p.array, q && q.array)) { p.needsUpdate = true; if (q) q.needsUpdate = true; } }); };
  Dents.prototype.reset = function () { this.lift(); this.M.forEach(m => { m.on.clear(); m.y.fill(0); m.v.fill(0); }); this.any = false; };
  const skinK = (s, f, opt) => { const g = (opt.softs || {})[s.group], sf = Math.max(.05, (opt.soft === undefined ? 1 : opt.soft) * (g === undefined ? 1 : g)); return {k: 1 / ((1 - f) * Math.pow(sf, 1.3) / s.k[3] + f * Math.pow(sf, 1.3) / 2300), sf}; };
  /* a dip never goes deeper than the flesh under that point allows (a forearm gives ~2 cm, a belly ~8): bone is below */
  const bottom = (a, m, i, sf) => { const L = (1.5 * m.th[i] + .05 * m.fl[i]) * Math.sqrt(Math.min(4, sf)), q = a / Math.max(L, .004); return a / Math.pow(1 + q * q * q * q, .25); };
  Dents.prototype.update = function (others, dt, jump) { others.forEach(o => liveBody(o.body)); const me = this.body, D = {d: 0, n: null, f: 0}, v = new THREE.Vector3(), t = new THREE.Vector3(), r = new THREE.Vector3();
    /* the other bodies' parts (posed now) that come near ours */
    const mine = me.segs.map(s => frame(s)), near = []; others.forEach(ot => { ot.body.segs.forEach(s => { const F = frame(s); mine.forEach((Fm, i) => { if (len(sub(Fm.c, F.c)) < Fm.s.rad + s.rad + .05) near.push({i, F, s, ot}); }); });
      ot.body.wps.forEach(w => { const F = frame(ot.body.segs[w.seg]), a = add(F.p, rot(F.q, w.a)), b = add(F.p, rot(F.q, w.b)), c = mul(add(a, b), .5); mine.forEach((Fm, i) => { if (len(sub(Fm.c, c)) < Fm.s.rad + w.len / 2 + .05) near.push({i, w, a, b, ot}); }); }); });
    if (!near.length && !this.any) return; const bySeg = {}; near.forEach(x => { (bySeg[x.i] = bySeg[x.i] || []).push(x); }); this.any = false;
    /* skin near a joint may belong to the next part: a part's list is its neighbours' too */
    const lists = me.segs.map((s, i) => { const L = (bySeg[i] || []).slice(); [s.par].concat(me.segs.map((x, j) => x.par === i ? j : -1)).forEach(j => { if (j >= 0) (bySeg[j] || []).forEach(x => { if (!L.some(y => y.s === x.s && y.w === x.w && y.ot === x.ot)) L.push(x); }); }); return L; });
    this.M.forEach(m => { const o = m.o; if (!o.visible) return; const g = m.g, pa = g.attributes.position.array, na = g.attributes.normal && g.attributes.normal.array, si = g.attributes.skinIndex.array, sw = g.attributes.skinWeight.array, B = o.skeleton.bones; SkinDent.rest(m, pa, na);
      const mats = new Map(), mat = j => { let x = mats.get(j); if (!x) { x = new THREE.Matrix4().multiplyMatrices(B[j].matrixWorld, o.skeleton.boneInverses[j]).multiply(o.bindMatrix).elements; mats.set(j, x); } return x; }, E = new Float32Array(16), mt = g.morphAttributes.position, inf = o.morphTargetInfluences, act = mt && inf ? inf.map((w, k) => Math.abs(w) > 1e-4 && mt[k] ? k : -1).filter(k => k >= 0) : [];
      /* 1: the skin points another body's skin has gone past; 2: how far in, along one way in; 3: a round dip wide enough for its depth, with a raised rim */
      const cand = []; let way = [0, 0, 0];
      if (near.length) for (let i = 0; i < m.n; i++) { if (m.weld[i] !== i) continue; const L = lists[m.segOf[i]]; if (!L || !L.length) continue; let x = m.P0[i * 3], y = m.P0[i * 3 + 1], z = m.P0[i * 3 + 2]; for (const k of act) { const a = mt[k].array, w = inf[k]; x += a[i * 3] * w; y += a[i * 3 + 1] * w; z += a[i * 3 + 2] * w; }
        const e = mat(m.dom[i]), qx = e[0] * x + e[4] * y + e[8] * z + e[12], qy = e[1] * x + e[5] * y + e[9] * z + e[13], qz = e[2] * x + e[6] * y + e[10] * z + e[14]; let ok = false; for (const c of L) { if (c.w) { if (segD([qx, qy, qz], c.a, c.b) < c.w.r + .14) { ok = true; break; } } else if (Math.hypot(qx - c.F.c[0], qy - c.F.c[1], qz - c.F.c[2]) < c.s.rad + .12) { ok = true; break; } } if (!ok) continue;
        E.fill(0); for (let k = 0; k < 4; k++) { const w = sw[i * 4 + k]; if (!w) continue; const a = mat(si[i * 4 + k]); for (let q = 0; q < 16; q++) E[q] += a[q] * w; }
        const p = [E[0] * x + E[4] * y + E[8] * z + E[12], E[1] * x + E[5] * y + E[9] * z + E[13], E[2] * x + E[6] * y + E[10] * z + E[14]], N = m.N0 ? [m.N0[i * 3], m.N0[i * 3 + 1], m.N0[i * 3 + 2]] : [0, 0, 1], n = unit([E[0] * N[0] + E[4] * N[1] + E[8] * N[2], E[1] * N[0] + E[5] * N[1] + E[9] * N[2], E[2] * N[0] + E[6] * N[1] + E[10] * N[2]]);
        const c = {i, p, n, L, E: E.slice(), in: null}; for (const o2 of L) { if (inside(o2, p, D)) { c.in = o2; way = sub(way, n); break; } } cand.push(c); }
      const goal = new Map(), hit = []; if (len(way) > 1e-6) { way = unit(way); let deep = 0;
        cand.forEach(c => { if (dot(c.n, way) > .35) return; let best = 0, bk = 1; for (const o2 of c.L) { const e = exitOf(o2, c.p, way, D); if (e > best) { best = e; bk = o2.w ? KW : skinK(o2.s, 0, o2.ot.opt).k; } } if (best < 5e-4) return;
          const S = me.segs[m.segOf[c.i]] || me.segs[0], K = skinK(S, m.fl[c.i], this.opt), sk = K.k, d = bottom(Math.min(.15, best) * (1 / sk) / (1 / sk + 1 / bk), m, c.i, K.sf); if (d > 4e-4) { hit.push([c.p, d, m.fl[c.i]]); deep = Math.max(deep, d); } });
        if (hit.length) { hit.sort((a, b) => b[1] - a[1]); const H2 = hit.length > 160 ? hit.filter((_, k) => k < 40 || k % Math.ceil(hit.length / 120) === 0) : hit;
          cand.forEach(c => { if (dot(c.n, way) > .5) return; const f = m.fl[c.i]; let a = 0, rim = 0; for (const [p, d] of H2) { const q = sub(c.p, p), l2 = dot(q, q), R = .016 + d * (.9 + .5 * f), u = l2 / (R * R); if (u < 1) { const w = d * (1 - u) * (1 - u); if (w > a) a = w; } if (d > deep * .5) { const g = Math.sqrt(l2) / (R * 1.55), b = d * .16 * (1 + f) * g * g * Math.exp(1 - g * g) * (l2 > R * R * .5 ? 1 : 0); if (b > rim) rim = b; } }
            a = bottom(a, m, c.i, skinK(me.segs[m.segOf[c.i]] || me.segs[0], f, this.opt).sf); rim = Math.max(0, Math.min(rim, .5 * m.th[c.i] + .02 * f) - a * .6); const v2 = add(mul(way, a), mul(c.n, rim)); if (len(v2) < 2e-4) return; goal.set(c.i, inv3(c.E, v2)); m.on.add(c.i); }); } }
      if (!m.on.size) { return; } const st = jump || !dt ? 0 : Math.max(1, Math.min(12, Math.round(dt * 240))), hh = st ? dt / st : 0; this.any = true;
      m.on.forEach(i => { const q = goal.get(i) || [0, 0, 0], y = m.y, V = m.v, o3 = i * 3; if (!st) { /* jumped here: the dip at rest */ y[o3] = q[0]; y[o3 + 1] = q[1]; y[o3 + 2] = q[2]; V[o3] = V[o3 + 1] = V[o3 + 2] = 0; if (!goal.has(i)) m.on.delete(i); return; }
        const f = m.fl[i], w = 2 * Math.PI * (goal.has(i) ? 22 : 11 - 5.5 * f), z = goal.has(i) ? .9 : .5 - .27 * f; for (let s = 0; s < st; s++) for (let k = 0; k < 3; k++) { V[o3 + k] = (V[o3 + k] + w * w * (q[k] - y[o3 + k]) * hh) / (1 + 2 * z * w * hh + w * w * hh * hh); y[o3 + k] += V[o3 + k] * hh; }
        if (!goal.has(i) && Math.abs(y[o3]) + Math.abs(y[o3 + 1]) + Math.abs(y[o3 + 2]) < 1.5e-4 && Math.abs(V[o3]) + Math.abs(V[o3 + 1]) + Math.abs(V[o3 + 2]) < .01) { y[o3] = y[o3 + 1] = y[o3 + 2] = V[o3] = V[o3 + 1] = V[o3 + 2] = 0; m.on.delete(i); } });
      /* write positions, then the normals of every triangle that changed */
      SkinDent.write(m, pa, na); g.attributes.position.needsUpdate = true; if (na) g.attributes.normal.needsUpdate = true; }); };
  /* is a world point inside another body's part; how far it is from there to the part's far side along a way */
  function inside(o, p, D) { if (o.w) return segD(p, o.a, o.b) < o.w.r + .004; const l = irot(o.F.q, sub(p, o.F.p)); if (o.s.hc) return o.s.live.some(h => { const x = h.l[0] - l[0], y = h.l[1] - l[1], z = h.l[2] - l[2]; return x * x + y * y + z * z < 3e-4; }); return mapDepth(o.s, l, 0, D) && D.d > 0; }
  function exitOf(o, p, way, D) { if (o.w) { let e = 0; for (let k = 0; k <= 15; k++) if (segD(add(p, mul(way, k * .01)), o.a, o.b) < o.w.r + .004) e = k * .01 + .004; return e; }
    const l = irot(o.F.q, sub(p, o.F.p)), w = irot(o.F.q, way); let e = 0;
    if (o.s.hc) { for (const h of o.s.live) { const q = sub(h.l, l), t = dot(q, w); if (t > e && t < .16) { const s2 = dot(q, q) - t * t; if (s2 < 3e-4) e = t; } } return e; }
    let on = false; for (let k = 0; k <= 15; k++) { const x = add(l, mul(w, k * .01)); if (mapDepth(o.s, x, 0, D) && D.d > 0) { on = true; e = k * .01 + .004; } else if (on || k > 4) break; } return on ? e : 0; }
  function frame(s) { s.bone.matrixWorld.decompose(TV, TQ, TS); const p = TV.toArray(), q = TQ.toArray(); return {s, p, q, c: add(p, rot(q, s.c))}; }
  const segN = (p, a, b) => { const d = sub(b, a), t = clamp(dot(sub(p, a), d) / dot(d, d), 0, 1); return sub(p, add(a, mul(d, t))); }, segD = (p, a, b) => len(segN(p, a, b));
  function inv3(e, v) { const a = e[0], b = e[4], c = e[8], d = e[1], f = e[5], g = e[9], h = e[2], i = e[6], j = e[10], A = f * j - g * i, B = -(d * j - g * h), C = d * i - f * h, det = a * A + b * B + c * C || 1; return [(A * v[0] - (b * j - c * i) * v[1] + (b * g - c * f) * v[2]) / det, (B * v[0] + (a * j - c * h) * v[1] - (a * g - c * d) * v[2]) / det, (C * v[0] - (a * i - b * h) * v[1] + (a * f - b * d) * v[2]) / det]; }

  return {FPS, SEGS, GROUPS, GROUP_NAMES, partName, groupOf, bare, buildBody, bodyMeshes, mapDepth, sampler, compose, poseTarget, Sim, applyFrame, toClip, Dents, frame, strike, weaponsOf, weaponsNow, m: {dot, cross, sub, add, mul, len, unit, rot, irot, qmul, conj, qlog, clamp}};
})();

'use strict';
/* skindent.js: skin dents, the part every V3 studio shares.
   Interaction Studio 3D works the dents out (interact3d.js, IX.Dents) and saves them in the scene file beside the
   animations (extras pb_dents: which skin points move, how far, 30 times a second). Any page that loads this file knows
   the dents of every scene .glb it reads (hook on GLTFLoader below) and draws them with

     SkinDent.draw(root, clipName, seconds, () => renderer.render(scene, camera));

   The skin is pressed in just before the picture and put back right after it, so a body is never saved, weighted or
   measured dented. The dents belong to the body the scene was saved with (mesh name + number of points): on another body
   the animation plays without them. An animation edited afterwards (its fingerprint changed) drops them too, until the
   scene is saved again in Interaction Studio 3D. */
const SkinDent = (() => {
  const FPS = 30, STEP = 32767, MIN = 2e-4;
  /* ---------------------------------------------------------------- one skin: points at one spot (seams) move as one */
  function skin(g) { const pa = g.attributes.position, n = pa.count, na = g.attributes.normal, key = new Map(), weld = new Uint32Array(n);
    for (let i = 0; i < n; i++) { const k = Math.round(pa.getX(i) * 2e4) + ',' + Math.round(pa.getY(i) * 2e4) + ',' + Math.round(pa.getZ(i) * 2e4); if (!key.has(k)) key.set(k, i); weld[i] = key.get(k); }
    // n0: a body with the breast base set on has points its cut added past this one (rigfit.js rfBaseCut); dents are kept by the body's own
    return {g, n, n0: g.userData.rfCut0 || 0, weld, P0: null, N0: null, y: new Float32Array(n * 3), on: new Set(), tri: null, twins: null, shown: null, hasN: !!na}; }
  /* triangles round each spot, for the new normals */
  function triOf(m) { if (m.tri) return m.tri; const ix = m.g.index ? m.g.index.array : null, nt = Math.floor(ix ? ix.length / 3 : m.n / 3), c = new Uint32Array(m.n + 1), at = t => ix ? ix[t] : t;
    for (let t = 0; t < nt * 3; t++) c[m.weld[at(t)] + 1]++; for (let i = 0; i < m.n; i++) c[i + 1] += c[i]; const L = new Uint32Array(nt * 3), p = c.slice(); for (let t = 0; t < nt * 3; t++) L[p[m.weld[at(t)]]++] = Math.floor(t / 3); return m.tri = {c, L, at}; }
  function rest(m, pa, na) { if (!m.P0) { m.P0 = Float32Array.from(pa); m.N0 = na ? Float32Array.from(na) : null; } }
  const at3 = (A, j) => [A[j * 3], A[j * 3 + 1], A[j * 3 + 2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const unit = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  /* write the pressed skin (m.y at the spots in m.on) into pa / na, normals of every triangle that changed included */
  function write(m, pa, na) { const tr = triOf(m), touched = new Set(), tris = new Set(), vs = new Set(); m.on.forEach(i => { for (let k = tr.c[i]; k < tr.c[i + 1]; k++) tris.add(tr.L[k]); }); tris.forEach(q => { for (let k = 0; k < 3; k++) vs.add(m.weld[tr.at(q * 3 + k)]); });
    const all = m.twins || (m.twins = (() => { const x = new Map(); for (let i = 0; i < m.n; i++) if (m.weld[i] !== i) { const w = m.weld[i]; if (!x.has(w)) x.set(w, []); x.get(w).push(i); } return x; })()), every = (i, fn) => { fn(i); const x = all.get(i); if (x) x.forEach(fn); };
    vs.forEach(i => every(i, j => { touched.add(j); for (let k = 0; k < 3; k++) pa[j * 3 + k] = m.P0[j * 3 + k] + m.y[i * 3 + k]; }));
    if (na && m.N0) { const dN = new Map(); tris.forEach(q => { const a = tr.at(q * 3), b = tr.at(q * 3 + 1), c = tr.at(q * 3 + 2), n1 = cross(sub(at3(pa, b), at3(pa, a)), sub(at3(pa, c), at3(pa, a))), A0 = at3(m.P0, a), n0 = cross(sub(at3(m.P0, b), A0), sub(at3(m.P0, c), A0));
        [a, b, c].forEach(j => { const w = m.weld[j], e = dN.get(w) || [0, 0, 0, 0, 0, 0]; for (let k = 0; k < 3; k++) { e[k] += n0[k]; e[k + 3] += n1[k]; } dN.set(w, e); }); });
      vs.forEach(i => { const e = dN.get(i); if (!e) return; const a = unit(e), b = unit([e[3], e[4], e[5]]), s = dot(a, b); if (s > .99999 || 1 + s < 1e-3) return; const c = cross(a, b), w = 1 + s, l = Math.hypot(c[0], c[1], c[2], w), q = [c[0] / l, c[1] / l, c[2] / l], qw = w / l;
        every(i, j => { const v = at3(m.N0, j), t = cross(q, v).map(x => x * 2), u = cross(q, t); for (let k = 0; k < 3; k++) na[j * 3 + k] = v[k] + qw * t[k] + u[k]; }); }); }
    m.shown = touched; return touched; }
  function lift(m, pa, na) { if (!m.shown) return false; m.shown.forEach(i => { for (let k = 0; k < 3; k++) { pa[i * 3 + k] = m.P0[i * 3 + k]; if (na && m.N0) na[i * 3 + k] = m.N0[i * 3 + k]; } }); m.shown = null; return true; }

  /* ---------------------------------------------------------------- saved form
     {fps, meshes: [{name, n, s, f: [[frame, count], ...], i: base64 of the point numbers, d: base64 of the way (16 bit)}]} */
  const b64 = a => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); };
  const un64 = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; };
  class Rec { constructor() { this.M = new Map(); }
    /* the dents drawn now, as frame f (30 a second) */
    add(f, name, m) { if (!m.on.size) return; let e = this.M.get(name); if (!e) this.M.set(name, e = {n: m.n, n0: m.n0, f: [], i: [], d: [], max: 0}); let c = 0; [...m.on].sort((a, b) => a - b).forEach(i => { const x = m.y[i * 3], y = m.y[i * 3 + 1], z = m.y[i * 3 + 2]; if (Math.hypot(x, y, z) < MIN) return; e.i.push(i); e.d.push(x, y, z); e.max = Math.max(e.max, Math.abs(x), Math.abs(y), Math.abs(z)); c++; }); if (c) e.f.push([f, c]); }
    pack() { const L = []; this.M.forEach((e, name) => { if (!e.i.length) return; const I = e.n > 65535 ? Uint32Array : Uint16Array; L.push({name, n: e.n, ...(e.n0 ? {n0: e.n0} : {}), s: e.max, f: e.f, i: b64(I.from(e.i)), d: b64(Int16Array.from(e.d, v => Math.round(v / e.max * STEP)))}); }); return {fps: FPS, meshes: L}; } }
  function unpack(P) { return P.meshes.map(e => { const I = e.n > 65535 ? Uint32Array : Uint16Array, ix = new I(un64(e.i)), d = new Int16Array(un64(e.d)), F = new Map(); let o = 0; e.f.forEach(([f, c]) => { F.set(f, [o, c]); o += c; }); return {name: e.name, n: e.n, n0: e.n0 || 0, k: e.s / STEP, ix, d, F, fps: P.fps || FPS}; }); }
  /* the dents at a moment -> m.y / m.on */
  function sample(E, t, m, lim = Infinity) { m.on.forEach(i => { m.y[i * 3] = m.y[i * 3 + 1] = m.y[i * 3 + 2] = 0; }); m.on.clear(); const f = Math.max(0, t * E.fps), f0 = Math.floor(f + 1e-6), u = Math.max(0, f - f0);
    [[f0, 1 - u], [f0 + 1, u]].forEach(([g, w]) => { const r = w > 1e-3 && E.F.get(g); if (!r) return; for (let k = r[0]; k < r[0] + r[1]; k++) { const i = E.ix[k]; if (i >= lim) continue; m.on.add(i); for (let j = 0; j < 3; j++) m.y[i * 3 + j] += E.d[k * 3 + j] * E.k * w; } }); return m.on.size > 0; }

  /* ---------------------------------------------------------------- fingerprint of a saved animation: changed = edited elsewhere */
  const SIG_B = ['Hips', 'Spine2', 'Head', 'LeftArm', 'LeftForeArm', 'RightArm', 'RightForeArm', 'LeftUpLeg', 'LeftLeg', 'RightUpLeg', 'RightLeg', 'LeftHand', 'RightHand'];
  function sigOf(clip) { const out = []; SIG_B.forEach(n => { const t = clip.tracks.find(x => x.name === n + '.quaternion'); if (!t) { out.push(0); return; } const I = t.createInterpolant(new Float32Array(4)); for (let k = 0; k <= 24; k++) { const q = I.evaluate(clip.duration * k / 24), s = q[3] < 0 ? -1 : 1; for (let j = 0; j < 3; j++) out.push(+(q[j] * s).toFixed(3)); } }); out.push(+clip.duration.toFixed(2)); return out; }
  const sameSig = (a, b) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < (i === a.length - 1 ? .06 : .02));

  /* ---------------------------------------------------------------- the scenes read so far: animation name -> its dents */
  const clips = new Map();
  function read(g) { const u = g && g.scene && g.scene.userData || {}, D = u.pb_dents; if (!u.pb_scene) return; const B = Object.values(u.pb_scene.baked || {});
    (g.animations || []).forEach(c => { const P = D && D[c.name]; if (!P) { clips.delete(c.name); return; } clips.set(c.name, {P, E: null, g, sig: (B.find(b => b.clip === c.name) || {}).sig}); }); }
  function of(name) { const e = clips.get(String(name || '').replace(/^scene_/, '')) || clips.get(name); if (!e) return null; if (!e.E) { let ok = true; try { if (typeof ktExpandAll === 'function') ktExpandAll(e.g); const c = e.g.animations.find(x => e.g.scene.userData.pb_dents[x.name] === e.P); ok = !e.sig || !c || sameSig(e.sig, sigOf(c)); } catch (x) { console.error(x); } e.E = ok ? unpack(e.P) : []; e.g = null; } return e.E.length ? e.E : null; }
  const skins = new WeakMap(), skinOf = g => { let m = skins.get(g); if (!m) skins.set(g, m = skin(g)); return m; };
  /* a body whose skin is shared with another one on stage gets its own copy first */
  function own(root, g) { let top = root; while (top.parent) top = top.parent; const inside = new Set(); root.traverse(o => { if (o.geometry === g) inside.add(o); }); let shared = false; top.traverse(o => { if (o.geometry === g && !inside.has(o)) shared = true; }); if (!shared) return g; const c = g.clone(); c.userData = g.userData; inside.forEach(o => { o.geometry = c; }); return c; }
  function press(root, name, t) { const E = root && of(name), out = []; if (!E) return out; const seen = new Set(), own0 = g => g.userData.rfCut0 || g.attributes.position.count;
    /* saved with the breast base set on / off or in another size than now: only the body's own points fit (the cut's are
       others), and the set and its joined edge both stay at rest, so the join stays closed */
    let other = false; root.traverse(o => { if (o.isSkinnedMesh && E.some(x => x.name === o.name && x.n !== o.geometry.attributes.position.count && (x.n0 || x.n) === own0(o.geometry))) other = true; });
    root.traverse(o => { if (!o.isSkinnedMesh || seen.has(o.geometry) || other && o.userData.rfBaseMesh) return; const e = E.find(x => x.name === o.name && (x.n === o.geometry.attributes.position.count || (x.n0 || x.n) === own0(o.geometry))); if (!e) return; const lim = e.n === o.geometry.attributes.position.count ? Infinity : own0(o.geometry); const g = own(root, o.geometry); seen.add(g); const m = skinOf(g); if (!sample(e, t, m, lim)) return;
      /* a file's own geometry may keep its points interleaved with other data: read and write through the attribute then */
      const p = g.attributes.position, n = g.attributes.normal, P = flat(p), N = n && (n.array instanceof Float32Array) && flat(n); m.P0 = m.N0 = null; rest(m, P, N); write(m, P, N); put(p, P, m.shown); if (N) put(n, N, m.shown); out.push({m, p, n: N && n, y: m.y, on: m.on}); }); return out; }
  const flat = a => { if (!a.isInterleavedBufferAttribute) return a.array; const o = new Float32Array(a.count * 3); for (let i = 0; i < a.count; i++) { o[i * 3] = a.getX(i); o[i * 3 + 1] = a.getY(i); o[i * 3 + 2] = a.getZ(i); } return o; };
  const put = (a, A, at) => { if (a.isInterleavedBufferAttribute) at.forEach(i => a.setXYZ(i, A[i * 3], A[i * 3 + 1], A[i * 3 + 2])); a.needsUpdate = true; };
  function release(L) { L.forEach(({m, p, n}) => { const at = m.shown; if (!at) return; at.forEach(i => { const k = i * 3; p.setXYZ(i, m.P0[k], m.P0[k + 1], m.P0[k + 2]); if (n) n.setXYZ(i, m.N0[k], m.N0[k + 1], m.N0[k + 2]); }); p.needsUpdate = true; if (n) n.needsUpdate = true; m.shown = null; }); }
  function draw(root, name, t, paint) { let L = []; try { L = press(root, name, t); } catch (e) { console.error(e); } try { paint(); } finally { release(L); } }

  if (typeof THREE !== 'undefined' && THREE.GLTFLoader) { const P = THREE.GLTFLoader.prototype, parse = P.parse; P.parse = function (data, path, done, fail) { return parse.call(this, data, path, g => { try { read(g); } catch (e) { console.error(e); } done(g); }, fail); }; }
  return {FPS, Rec, skin, rest, write, lift, sample, unpack, read, of, press, release, draw, sigOf, sameSig};
})();

// Builds the Worldwalker (assets/creatures/worldwalker.glb): a mountain on four legs with a forest and a village on its
// back. No downloaded art: capsules melted together (smooth union), meshed with surface nets, skinned to 18 joints.
// js/creatures3d.js plants its feet on the planet, so there are no clips in the file.
//   npm i @gltf-transform/core   (any folder)      node worldwalker_bake.mjs <output folder>
import { Document, NodeIO } from '@gltf-transform/core';
import fs from 'fs';
import path from 'path';
const OUT = process.argv[2] || '.';
let seed = 11; const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const r = (a, b) => a + rnd() * (b - a);

// ---- joints (metres, +Z = forward, +X = its left): name, parent, position
const JT = [['root', -1, [0, 0, 0]], ['body', 0, [0, 17, 0]], ['neck', 1, [0, 19.5, 12]], ['head', 2, [0, 23, 20.5]], ['jaw', 3, [0, 20.8, 21]], ['tail1', 1, [0, 16, -13]], ['tail2', 5, [0, 12.5, -18.5]]];
const LEG = {}; for (const [n, z0, k] of [['F', 8.5, 1], ['B', -8.5, 1]]) for (const s of [1, -1]) {
  const id = n + (s > 0 ? 'L' : 'R'), b = JT.length;
  JT.push(['hip' + id, 1, [s * 4.8, 15.5, z0]], ['knee' + id, b, [s * 6.4, 8.2, z0 + 2.6 * k]], ['foot' + id, b + 1, [s * 6.6, 1.6, z0 - .4]]); LEG[id] = b; }
const J = n => JT.findIndex(j => j[0] === n);

// ---- capsules: ends, radii, joint
const C = [], cap = (j, a, b, ra, rb, k) => C.push({ j: J(j), a, b, ra, rb, k: k || 2.3 });
cap('body', [0, 17, -9], [0, 18, 9], 6.6, 7.4); cap('body', [0, 22, -3.5], [.6, 26.5, -3], 5.4, 2.6); cap('body', [-.6, 23, 4], [-1, 30, 5.2], 5, 1.5);
cap('body', [1.6, 20.5, -9], [1.2, 24.5, -10], 4, 2); cap('body', [3.5, 21, .5], [4.4, 24, .5], 3.4, 1.5); cap('body', [-3.8, 20.5, -4], [-4.8, 23.4, -5], 3.2, 1.3);
cap('neck', [0, 19, 12.5], [0, 22.6, 20], 4.8, 3.5); cap('head', [0, 23, 20.5], [0, 21.2, 26.6], 3.7, 2.1); cap('head', [0, 24.6, 21], [0, 24.2, 23.8], 2.4, 1.6, 1); cap('jaw', [0, 20.6, 21.4], [0, 18.2, 25.8], 2.0, 1.05, .35);
cap('tail1', [0, 16.4, -13], [0, 12.5, -18.5], 3.7, 2.4); cap('tail2', [0, 12.5, -18.5], [0, 8.6, -25.5], 2.4, .7);
for (const id in LEG) { const h = JT[LEG[id]][2], n = JT[LEG[id] + 1][2], f = JT[LEG[id] + 2][2], front = id[0] === 'F';
  cap('hip' + id, h, n, front ? 4.1 : 4.4, 2.7); cap('knee' + id, n, [f[0], 2.6, f[2]], 2.6, 2.7, 1.4); cap('foot' + id, [f[0], 1.7, f[2]], [f[0] * 1.03, 1.1, f[2] + 1.9], 2.9, 2.0, .8); }
const ROUGH = .7, FS = 3.2;
const segD = (c, x, y, z) => { const a = c.a, ux = c.b[0] - a[0], uy = c.b[1] - a[1], uz = c.b[2] - a[2], L = ux * ux + uy * uy + uz * uz || 1e-9; let t = ((x - a[0]) * ux + (y - a[1]) * uy + (z - a[2]) * uz) / L; t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(x - a[0] - ux * t, y - a[1] - uy * t, z - a[2] - uz * t) - (c.ra + (c.rb - c.ra) * t); };
const field = (x, y, z) => { let d = 1e9; for (const c of C) { const q = segD(c, x, y, z), k = c.k, h = Math.max(0, Math.min(1, .5 + .5 * (d - q) / k)); d = d * (1 - h) + q * h - k * h * (1 - h); }
  return d + ROUGH * (Math.sin(x * 3.1 / FS + 4) * Math.sin(y * 2.7 / FS + 1) * Math.sin(z * 3.3 / FS + 2) + .5 * Math.sin(x * 7.3 / FS) * Math.sin(y * 6.1 / FS + 4) * Math.sin(z * 6.7 / FS)); };

// ---- surface nets
const lo = [-12, -1.6, -28], hi = [12, 33, 31], h = .62, N = lo.map((v, i) => Math.ceil((hi[i] - v) / h) + 1), [nx, ny, nz] = N, D = new Float32Array(nx * ny * nz), id = (i, j, k) => i + nx * (j + ny * k);
for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) D[id(i, j, k)] = field(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
const vi = new Int32Array(nx * ny * nz).fill(-1), P = [], T = [];
for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { const g = []; let m = 0; for (let q = 0; q < 8; q++) { g[q] = D[id(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2))]; if (g[q] < 0) m |= 1 << q; } if (!m || m === 255) continue;
  let X = 0, Y = 0, Z = 0, c = 0; for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) { if (a & b) continue; const e = a | b; if ((g[a] < 0) === (g[e] < 0)) continue; const t = g[a] / (g[a] - g[e]); X += (a & 1) + (b === 1 ? t : 0); Y += (a >> 1 & 1) + (b === 2 ? t : 0); Z += (a >> 2) + (b === 4 ? t : 0); c++; }
  vi[id(i, j, k)] = P.length; P.push([lo[0] + (i + X / c) * h, lo[1] + (j + Y / c) * h, lo[2] + (k + Z / c) * h]); }
const quad = (a, b, c, d, s) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; s ? T.push([a, b, c], [a, c, d]) : T.push([a, c, b], [a, d, c]); };
for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const s = D[id(i, j, k)] < 0;
  if (s !== D[id(i + 1, j, k)] < 0) quad(vi[id(i, j - 1, k - 1)], vi[id(i, j, k - 1)], vi[id(i, j, k)], vi[id(i, j - 1, k)], s);
  if (s !== D[id(i, j + 1, k)] < 0) quad(vi[id(i - 1, j, k - 1)], vi[id(i - 1, j, k)], vi[id(i, j, k)], vi[id(i, j, k - 1)], s);
  if (s !== D[id(i, j, k + 1)] < 0) quad(vi[id(i - 1, j - 1, k)], vi[id(i, j - 1, k)], vi[id(i, j, k)], vi[id(i - 1, j, k)], s); }

// ---- output arrays; every part = positions + triangles + a colour + a joint (or soft weights)
const pos = [], nor = [], col = [], jo = [], we = [], ix = [], eye = { pos: [], nor: [], col: [], jo: [], we: [], ix: [] };
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), hex = c => [(c >> 16 & 255) / 255, (c >> 8 & 255) / 255, (c & 255) / 255];
const normals = (V, F) => { const n = V.map(() => [0, 0, 0]); for (const [a, b, c] of F) { const A = V[a], B = V[b], Q = V[c], u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [Q[0] - A[0], Q[1] - A[1], Q[2] - A[2]], m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; for (const q of [a, b, c]) for (let i = 0; i < 3; i++) n[q][i] += m[i]; } return n.map(q => { const l = Math.hypot(...q) || 1; return q.map(x => x / l); }); };
{ const n = normals(P, T), rock = hex(0x8a8794), belly = hex(0x55505f), moss = hex(0x6fae5a), moss2 = hex(0x4f8a48), dark = hex(0x6c6876);
  P.forEach((p, i) => { const d = {}; let mn = 1e9; for (const c of C) { const q = segD(c, ...p); d[c.j] = Math.min(d[c.j] ?? 1e9, q); mn = Math.min(mn, d[c.j]); }
    const w = Object.entries(d).map(([j, q]) => [+j, Math.exp(-(q - mn) / .85)]).sort((a, b) => b[1] - a[1]).slice(0, 4), s = w.reduce((a, q) => a + q[1], 0); while (w.length < 4) w.push([0, 0]);
    let c = mix(rock, dark, .5 + .5 * Math.sin(p[1] * 1.3 + Math.sin(p[0] * .6) * 1.5 + p[2] * .15)); if (n[i][1] < -.4) c = mix(c, belly, .6);
    const up = Math.max(0, Math.min(1, (n[i][1] - .38) * 3.2)) * (p[1] > 7 ? 1 : .35); c = mix(c, Math.sin(p[0] * .8 + p[2] * .5) > 0 ? moss : moss2, up); const k = 1 + r(-.05, .05);
    pos.push(...p); nor.push(...n[i]); col.push(...c.map(v => Math.min(1, v * k))); w.forEach(q => { jo.push(q[0]); we.push(q[1] / s); }); });
  T.forEach(t => ix.push(...t)); }
function part(o, V, F, c, j, flat) { if (flat) { const W = [], G = []; F.forEach(f => { G.push([W.length, W.length + 1, W.length + 2]); f.forEach(q => W.push(V[q])); }); V = W; F = G; }
  const b = o.pos.length / 3, n = normals(V, F); V.forEach((p, i) => { o.pos.push(...p); o.nor.push(...n[i]); o.col.push(...c); o.jo.push(j, 0, 0, 0); o.we.push(1, 0, 0, 0); }); F.forEach(f => o.ix.push(...f.map(q => q + b))); }
const O = { pos, nor, col, jo, we, ix };
// a cone / frustum from a to b
function cone(o, a, b, ra, rb, c, j, sg = 6) { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d), w = d.map(v => v / L), t = Math.abs(w[1]) < .9 ? [0, 1, 0] : [1, 0, 0]; let u = [w[1] * t[2] - w[2] * t[1], w[2] * t[0] - w[0] * t[2], w[0] * t[1] - w[1] * t[0]]; const l = Math.hypot(...u); u = u.map(v => v / l); const v = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]];
  const V = [], F = []; for (let i = 0; i < sg; i++) { const q = i / sg * 6.2832, x = Math.cos(q), y = Math.sin(q); V.push(a.map((p, k) => p + (u[k] * x + v[k] * y) * ra), b.map((p, k) => p + (u[k] * x + v[k] * y) * rb)); } V.push(b.slice());
  for (let i = 0; i < sg; i++) { const n = (i + 1) % sg; F.push([i * 2, n * 2, i * 2 + 1], [n * 2, n * 2 + 1, i * 2 + 1], [i * 2 + 1, n * 2 + 1, sg * 2]); } part(o, V, F, c, j, true); }
function blob(o, p, rx, ry, c, j) { const t = 1.618, V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(v => { const k = 1 / 1.902 * r(.88, 1.12); return [p[0] + v[0] * k * rx, p[1] + v[1] * k * ry, p[2] + v[2] * k * rx]; });
  part(o, V, [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]], c, j, true); }
// horns (three bent pieces a side), tusks, brow spikes, eyes
const bone = hex(0xe9dcc0), head = J('head'), jaw = J('jaw');
for (const s of [1, -1]) { const H = [[1.9 * s, 25.6, 20.6], [4.9 * s, 28.2, 18.6], [6.6 * s, 31.6, 19.4], [6.3 * s, 34.6, 22.2]], R = [1.25, .95, .6, .05];
  for (let i = 0; i < 3; i++) cone(O, H[i], H[i + 1], R[i], R[i + 1], mix(bone, hex(0xb9a37e), 1 - i / 3), head, 7);
  cone(O, [1.6 * s, 20.6, 25.4], [2.9 * s, 18.6, 28.4], .62, .42, bone, head, 6); cone(O, [2.9 * s, 18.6, 28.4], [2.5 * s, 20.2, 31.2], .42, .04, bone, head, 6);
  for (let i = 0; i < 4; i++) cone(O, [(1.35 - i * .12) * s, 19.3 - i * .16, 23.2 + i * .85], [(1.4 - i * .12) * s, 20.4 - i * .16, 23.5 + i * .85], .24, .02, bone, jaw, 4);
  blob(eye, [2.55 * s, 23.5, 24.1], .62, .5, hex(0xffc66a), head); }
// spine plates, forest, village: seated on the skin by marching down
const seat = (x, z) => { let y = 33; while (y > 9 && field(x, y, z) > 0) y -= .15; return y > 9.2 ? y : null; }, slope = (x, z) => { const a = seat(x + .5, z), b = seat(x - .5, z), c = seat(x, z + .5), d = seat(x, z - .5); return [a, b, c, d].includes(null) ? 9 : Math.hypot(a - b, c - d); }, body = J('body');
for (let i = 0; i < 7; i++) { const z = -12 + i * 3.2, x = r(-.5, .5), y = seat(x, z); if (y) cone(O, [x, y - .8, z], [x + r(-.5, .5), y + r(2, 3.6), z - 1.3], r(.9, 1.3), .05, mix(hex(0x6c6876), hex(0xb9b4c4), rnd()), body, 5); }
for (let i = 0; i < 5; i++) { const y = 15.6 - i * 1.5, z = -14 - i * 2; cone(O, [0, y + 2.2 - i * .3, z], [0, y + 4.6 - i * .5, z - 1.5], .8 - i * .1, .04, hex(0x7f7a8c), i < 3 ? J('tail1') : J('tail2'), 5); }
const spots = []; let trees = 0, houses = 0;
for (let i = 0; i < 9000 && trees < 170; i++) { const x = r(-6.6, 6.6), z = r(-14, 13.5), y = seat(x, z); if (y == null || y < 15) continue; const sl = slope(x, z), gap = houses < 11 && sl < .55 ? 1.5 : .62; if (sl > 1.7 || spots.some(q => Math.hypot(q[0] - x, q[1] - z) < Math.max(gap, q[2]))) continue;
  if (houses < 11 && sl < .55) { houses++; spots.push([x, z, 1.5]); const a = r(0, 3.1), w = r(.42, .6), ca = Math.cos(a), sa = Math.sin(a), q = (dx, dy, dz) => [x + dx * ca - dz * sa, y - .3 + dy, z + dx * sa + dz * ca], H = .95;
    const V = [q(-w, 0, -w), q(w, 0, -w), q(w, 0, w), q(-w, 0, w), q(-w, H, -w), q(w, H, -w), q(w, H, w), q(-w, H, w)]; part(O, V, [[0, 4, 1], [1, 4, 5], [1, 5, 2], [2, 5, 6], [2, 6, 3], [3, 6, 7], [3, 7, 0], [0, 7, 4]], hex(0xe8dcc4), body, true);
    const e = w * 1.3, G = [q(-e, H, -e), q(e, H, -e), q(e, H, e), q(-e, H, e), q(-e, H + .8, 0), q(e, H + .8, 0)]; part(O, G, [[0, 4, 1], [1, 4, 5], [2, 5, 3], [3, 5, 4], [0, 3, 4], [1, 5, 2], [0, 1, 2], [0, 2, 3]], hex([0xd8573a, 0xc9743a, 0x4a6fa8][houses % 3]), body, true); continue; }
  trees++; const s = r(.7, 1.25), c = hex([0x3f8a46, 0x57a24c, 0x2f7440, 0x3f8a46, 0xe7a5bf][trees % 9 === 0 ? 4 : trees % 4]); spots.push([x, z, .5]);
  cone(O, [x, y - .3, z], [x, y + .6 * s, z], .11 * s, .09 * s, hex(0x5d4433), body, 4);
  if (trees % 3) { cone(O, [x, y + .35 * s, z], [x, y + 1.5 * s, z], .58 * s, .02, c, body, 6); cone(O, [x, y + 1.0 * s, z], [x, y + 2.1 * s, z], .42 * s, .02, mix(c, [1, 1, 1], .1), body, 6); } else blob(O, [x, y + 1.15 * s, z], .7 * s, .65 * s, c, body); }

// ---- write
const doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene(), acc = (t, a, n) => doc.createAccessor().setType(t).setArray(a).setNormalized(!!n).setBuffer(buf);
const nodes = JT.map(([n, p, at]) => { const q = p < 0 ? [0, 0, 0] : JT[p][2]; return doc.createNode(n).setTranslation(at.map((v, i) => v - q[i])); });
JT.forEach(([, p], i) => p < 0 ? scene.addChild(nodes[i]) : nodes[p].addChild(nodes[i]));
const skin = doc.createSkin('worldwalker').setInverseBindMatrices(acc('MAT4', new Float32Array(JT.flatMap(j => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -j[2][0], -j[2][1], -j[2][2], 1])))); nodes.forEach(n => skin.addJoint(n));
const bytes = w => { const o = new Uint8Array(w.length); for (let i = 0; i < w.length; i += 4) { const q = [0, 1, 2, 3].map(k => Math.round(w[i + k] * 255)); q[0] += 255 - q[0] - q[1] - q[2] - q[3]; o.set(q, i); } return o; };
for (const [name, o] of [['rock', O], ['eyes', eye]]) { const nv = o.pos.length / 3, m = doc.createMaterial(name).setRoughnessFactor(1).setMetallicFactor(0), c4 = new Uint8Array(nv * 4); for (let i = 0; i < nv; i++) { for (let k = 0; k < 3; k++) c4[i * 4 + k] = Math.round(o.col[i * 3 + k] * 255); c4[i * 4 + 3] = 255; }
  const p = doc.createPrimitive().setMaterial(m).setAttribute('POSITION', acc('VEC3', new Float32Array(o.pos))).setAttribute('NORMAL', acc('VEC3', new Float32Array(o.nor))).setAttribute('COLOR_0', acc('VEC4', c4, true)).setAttribute('JOINTS_0', acc('VEC4', new Uint8Array(o.jo))).setAttribute('WEIGHTS_0', acc('VEC4', bytes(o.we), true)).setIndices(acc('SCALAR', nv > 65535 ? new Uint32Array(o.ix) : new Uint16Array(o.ix)));
  scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(p)).setSkin(skin)); console.log(name, nv, 'vertices', o.ix.length / 3, 'triangles'); }
const bin = await new NodeIO().writeBinary(doc); fs.writeFileSync(path.join(OUT, 'worldwalker.glb'), bin); console.log((bin.length / 1024 | 0) + ' KB', trees + ' trees', houses + ' houses');

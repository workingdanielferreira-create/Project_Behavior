'use strict';
/* sceneplay.js: the cast of a scene (Interaction Studio 3D, characters/scenes/<Scene>.glb), shared by the pages that put
   all of its characters on stage: Interaction Studio 3D (design + fitting) and World Studio 3D (ScenePlay.open).
   load(path) reads a file of the characters folder (ArrayBuffer or null). */
const ScenePlay = (() => {
  const UAL = 'ual_swordsman/ual_swordsman.glb';
  async function parse(buf) { const g = await c3dParse(buf); if (typeof ktExpandAll === 'function') ktExpandAll(g); return g; }
  /* the Character Studio design a cast member is built from; glb(path) = a parsed file, or null when it is not there */
  async function designOf(a, load, glb) { let d = null, own = '';
    if (a.src.kind === 'char') { const b = await load(a.src.id + '/' + a.src.id + '.char3d.json'); if (!b) throw new Error('no saved character ' + a.src.id); d = JSON.parse(new TextDecoder().decode(b)); }
    else if (a.src.kind === 'fighter') { d = c3dDefault(); d.name = a.src.id; d.base = 'ual'; d.parts = {}; own = a.src.id + '/' + a.src.id + '.glb'; try { const g = await glb(own), w = (((g || {}).scene || {}).userData || {}).pb_body; if (w && w.weapons) d.weapons = {R: w.weapons.R || false, L: w.weapons.L || false}; } catch (e) {} }
    else { const B = C3D_BASES.find(b => b.id === a.src.id); d = c3dDefault(); d.name = a.src.id; d.base = B ? B.id : a.src.id; d.skin = B && B.skins && B.skins[0] ? B.skins[0].id : ''; if (!/^ubc_/.test(d.base)) d.parts = {}; }
    ['R', 'L'].forEach(s => { const w = a.weapons && a.weapons[s]; if (w === '') d.weapons = Object.assign({}, d.weapons, {[s]: false}); else if (w) d.weapons = Object.assign({}, d.weapons, {[s]: pbwModelCfg(w, true)}); });
    return {d, own}; }
  /* a clip fitted to a built body by the game's own retargeting */
  function fit(ch, clip, from) { const r = ch.root, p = r.position.clone(), q = r.quaternion.clone(), up = r.parent; if (up) up.remove(r); r.position.set(0, 0, 0); r.quaternion.set(0, 0, 0, 1); c3dRestPose(ch); r.updateMatrixWorld(true); const out = rtClips([clip], from, ch.model)[clip.name];
    r.position.copy(p); r.quaternion.copy(q); if (up) up.add(r); r.updateMatrixWorld(true); return out; }

  /* a saved scene on stage: root holds the whole cast (origin = the middle of Interaction Studio's floor) */
  async function open(buf, load, grad) { const g = await parse(buf), doc = (g.scene.userData || {}).pb_scene; if (!doc || doc.format !== 'pb_scene') throw new Error('that file is not a scene of Interaction Studio 3D');
    const root = new THREE.Group(), cast = [], bad = []; root.name = 'Scene';
    for (const a of doc.actors) { try { const k = (doc.baked || {})[a.id], clip = k && g.animations.find(c => c.name === k.clip); if (!clip) throw new Error('has no animation in the file');
        const {d} = await designOf(a, load, async p => { const b = await load(p); return b ? parse(b) : null; }), ch = await c3dBuild(d, load, grad), c = fit(ch, clip, g.scene), mix = new THREE.AnimationMixer(ch.model), act = mix.clipAction(c); act.setLoop(THREE.LoopOnce); act.clampWhenFinished = true; act.play();
        ch.root.position.set(a.x, 0, a.z); ch.root.rotation.set(0, a.yaw * Math.PI / 180, 0); root.add(ch.root); cast.push({a, ch, clip, mix, act, sw: null, face: c3dFaceMeshes(ch.root), faceSt: {}}); }
      catch (e) { console.error(e); bad.push(a.label + ': ' + e.message); } }
    const S = {doc, root, cast, bad, dur: Math.max(.1, doc.dur || 0, ...cast.map(c => c.clip.duration)),
      /* the cast at t seconds; dt = time since the last picture (0 = paused, for the hair / cloth / flesh springs) */
      show(t, dt) { cast.forEach(c => { c.act.enabled = true; c.act.paused = false; c.act.time = Math.min(t, c.clip.duration - 1e-4); c.mix.update(0); if (!c.sw || c.sw.key !== c.ch.swKey) { c.sw = c3dSwingSetup(c.ch.model); c.sw.key = c.ch.swKey; }
          c.ch.root.updateMatrixWorld(true); c3dSwingTick(c.sw, dt, c.ch.design.swing_on !== false); c3dFaceTick(c.faceSt, c.face, {}, dt, true); }); S.t = t; },
      /* draw the picture with every character's skin dents pressed in */
      draw(paint) { cast.reduce((f, c) => () => SkinDent.draw(c.ch.root, c.clip.name, S.t || 0, f), paint)(); },
      dispose() { if (root.parent) root.parent.remove(root); cast.forEach(c => c.mix.stopAllAction()); }};
    S.show(0, 0); return S; }

  /* a scene's place on the planet: doc.spot = {u: [x, y, z] (planet space, up = the start spot), yaw (deg)} */
  const spotU = doc => { const u = doc.spot && doc.spot.u; return u ? new THREE.Vector3(u[0], u[1], u[2]).normalize() : new THREE.Vector3(0, 1, 0); };
  /* the flat ring a scene stands on: its physics' ground is flat, the planet is not */
  function ring(grad) { const m = new THREE.Mesh(new THREE.CylinderGeometry(7, 7.6, 2.4, 40), new THREE.MeshToonMaterial({color: 0x6d7284, gradientMap: grad || null})); m.position.y = -1.2; return m; }
  /* how high a ring has to stand so no ground comes through it */
  const spotH = (world, u) => { let h = world.hU(u); if (world.terrOn) for (const r of [2.5, 5, 7]) for (const q of world._ring(u, r, 12)) h = Math.max(h, world.hU(q) - r * r / (2 * world.R)); return h; };
  /* turn the planet so the scene's spot is on top, under a flat ring at height 0 (the ring's middle = 0, 0) */
  function standAt(world, spot) { const u = spotU({spot}), o = new THREE.Object3D(); world.orient(o, u, 0, 0); o.rotateY(((spot || {}).yaw || 0) * Math.PI / 180); world.Q.copy(o.quaternion).invert(); world.A.set(0, 0, 0); world._place(); world.root.position.y -= spotH(world, u); world.root.updateMatrixWorld(true); }
  /* the scene file with its place changed: only that is rewritten (the JSON part of the .glb), everything else byte for byte */
  function withSpot(buf, spot) { const v = new DataView(buf); if (v.getUint32(0, true) !== 0x46546C67) throw new Error('not a .glb'); const n = v.getUint32(12, true), js = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, n)));
    const sc = js.scenes.find(s => s.extras && s.extras.pb_scene); if (!sc) throw new Error('no scene in that file'); const D = sc.extras.pb_scene; if (spot) { D.spot = spot; D.env = 'planet'; } else delete D.spot;
    let t = new TextEncoder().encode(JSON.stringify(js)); const pad = (4 - t.length % 4) % 4, rest = new Uint8Array(buf, 20 + n), out = new Uint8Array(20 + t.length + pad + rest.length), w = new DataView(out.buffer); out.set(new Uint8Array(buf, 0, 20)); w.setUint32(8, out.length, true); w.setUint32(12, t.length + pad, true); out.set(t, 20); out.fill(32, 20 + t.length, 20 + t.length + pad); out.set(rest, 20 + t.length + pad); return out.buffer; }
  return {parse, designOf, fit, open, spotU, standAt, ring, withSpot};
})();

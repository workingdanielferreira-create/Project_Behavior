'use strict';
/* Anime filter (Daniel 2026-12-27, option 3 "toon material + three.js OutlineEffect"): the whole game drawn as cel-shaded anime.
   - every lit material is a MeshToonMaterial on ONE shared 3-tone ramp (shadow / mid / light), so all the world shades alike;
     lit materials of other kinds (standard, phong, lambert: .glb bodies, imported kits) get a toon twin (colour / emissive shared
     by reference, so hit flashes and tints still show), swapped back when the filter is off
   - the light rig leans on the sun while on (less flat sky light), so the three bands read instead of melting into one
   - Anime paint: photo textures on the world (ground, rock, walls; never a skinned body) are repainted flat (averaged at
     eighth size, then colour-stepped at half size for crisp paint edges), so photo detail does not sit next to flat paint
   - three.js's OutlineEffect (lib/OutlineEffect.js, r128, MIT) draws an even ink line round every solid mesh (inverted hull in
     screen-space thickness), bent with the planet like everything else (pbBend + PB_NOBEND carried over)
   - no outline on: shader / additive / see-through / unlit FX and shells, alpha-cut leaf cards (their hull is the whole card),
     decals, flat two-sided sheets, points, lines, sprites, and the hand-made ink hulls that already exist
   Settings > Anime filter (on / off), Anime ink (line thickness %), Anime shadow (shadow tone %), Anime paint (on / off). */
const Anime = (function(){
  const RAMP_W = 3, ramp = new THREE.DataTexture(new Uint8Array(RAMP_W * 4), RAMP_W, 1, THREE.RGBAFormat);
  ramp.minFilter = ramp.magFilter = THREE.NearestFilter; ramp.generateMipmaps = false;
  let rampKey = '', effect = null, on = false, paintOn = false;
  const seen = new WeakSet(), toonOf = new WeakMap(), origOf = new WeakMap();   // origOf: mesh -> its own material(s) while it wears our twin
  const lights = new Map();   // light -> its own intensity while on
  const texOrig = new WeakMap(), skinTex = new WeakSet(), painted = new Set();   // painted: textures repainted while Anime paint is on
  const NO_INK = {visible: false}, INK = {};
  const HEMI_K = .45, SUN_K = 1.4;   // light rig while drawing (sky light down, sun up: about the same brightness on a lit side); applied per frame, as Wild world resets the lights every frame

  function setRamp() {   // shadow / mid / light, kept a little under white so the frame is never glaring
    const sh = Math.max(0, Math.min(100, settings.animeShadePct == null ? 55 : settings.animeShadePct)) / 100;
    const key = sh.toFixed(3); if (key === rampKey) return; rampKey = key;
    const L = 236, M = Math.round(L * (.5 + sh * .26)), S = Math.round(L * sh * .78);
    const d = ramp.image.data; [S, M, L].forEach((v, i) => { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; });
    ramp.needsUpdate = true; }

  const solidLit = m => m && (m.isMeshStandardMaterial || m.isMeshPhongMaterial || m.isMeshLambertMaterial) && !m.isShaderMaterial;
  const gameRamp = t => t && t.isDataTexture && t.image && t.image.width <= 4 && t.image.height === 1;   // the game's own 3-step ramps
  function inkFree(m) {   // materials that must not get the outline (checked every frame: fades turn transparent later)
    return m.isShaderMaterial || m.isRawShaderMaterial || m.isPointsMaterial || m.isLineBasicMaterial || m.isSpriteMaterial || m.wireframe ||
      m.isMeshBasicMaterial ||   // unlit: sky / atmosphere shells (the camera stands inside them: their hull would black out the sky), glows, ink
      (m.blending != null && m.blending !== THREE.NormalBlending) || m.transparent || m.opacity < .98 || m.alphaTest > 0 ||
      m.side === THREE.BackSide || m.polygonOffset ||   // the hand-made ink hulls, decals laid on the ground
      m.depthWrite === false || m.colorWrite === false || m.visible === false; }
  function toonCopy(m) {   // a toon twin of a standard / phong / lambert material (same paint, the shared ramp)
    let t = toonOf.get(m); if (t) return t;
    t = new THREE.MeshToonMaterial({map: m.map || null, gradientMap: ramp, vertexColors: !!m.vertexColors,
      skinning: !!m.skinning, morphTargets: !!m.morphTargets, morphNormals: !!m.morphNormals, side: m.side, transparent: m.transparent, opacity: m.opacity,
      alphaTest: m.alphaTest || 0, alphaMap: m.alphaMap || null, emissiveMap: m.emissiveMap || null,
      depthWrite: m.depthWrite, depthTest: m.depthTest, fog: m.fog !== false});
    if (m.color) t.color = m.color; if (m.emissive) t.emissive = m.emissive;   // by reference: code editing the original (hit flash, tint) still shows
    if (m.defines) t.defines = Object.assign({}, m.defines);
    t.name = m.name; t.userData = m.userData; toonOf.set(m, t); return t; }
  function sync(t, m) { if (t.opacity !== m.opacity) t.opacity = m.opacity; if (t.visible !== m.visible) t.visible = m.visible;
    if (t.map !== (m.map || null)) { t.map = m.map || null; t.needsUpdate = true; } if (t.transparent !== m.transparent) { t.transparent = m.transparent; t.needsUpdate = true; } }

  function flattenTex(tex) {   // Anime paint: the texture repainted soft and flat (eighth-size average, colour steps)
    if (texOrig.has(tex) || skinTex.has(tex) || tex.isDataTexture || tex.isCompressedTexture || tex.isVideoTexture) return;
    const im = tex.image;   // only loaded pictures (photo / kit textures); canvases are the game's own drawn gradients and labels
    if (!im || !((typeof ImageBitmap !== 'undefined' && im instanceof ImageBitmap) || (typeof HTMLImageElement !== 'undefined' && im instanceof HTMLImageElement))) return;
    if (!(im.width >= 128 && im.height >= 128) || im.complete === false) return;
    try {
      const sw = Math.max(8, im.width >> 3), shh = Math.max(8, im.height >> 3), sm = document.createElement('canvas'); sm.width = sw; sm.height = shh;
      const gs = sm.getContext('2d'); gs.imageSmoothingEnabled = true; gs.imageSmoothingQuality = 'high'; gs.drawImage(im, 0, 0, sw, shh);   // 1/8: photo detail averaged away
      const w = Math.max(16, im.width >> 1), h = Math.max(16, im.height >> 1), c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(sm, 0, 0, w, h);    // back up to 1/2, then stepped: crisp paint edges
      const D = g.getImageData(0, 0, w, h), d = D.data, Q = 36;
      for (let i = 0; i < d.length; i += 4) { d[i] = Math.round(d[i] / Q) * Q; d[i + 1] = Math.round(d[i + 1] / Q) * Q; d[i + 2] = Math.round(d[i + 2] / Q) * Q; }
      g.putImageData(D, 0, 0); texOrig.set(tex, im); tex.image = c; tex.needsUpdate = true; painted.add(tex);
    } catch (e) { texOrig.set(tex, null); }   // a texture we may not read (cross-origin): left as it is
  }
  function unpaint() { for (const t of painted) { const im = texOrig.get(t); if (im) { t.image = im; t.needsUpdate = true; } texOrig.delete(t); } painted.clear(); }

  function prep(m, skinned) {   // shared ramp on the game's toon ramps (once), outline yes / no (every frame)
    if (!m) return;
    if (!seen.has(m)) { seen.add(m);
      if (m.isMeshToonMaterial && gameRamp(m.gradientMap) && !m.onBeforeCompile.toString().includes('gradientMap')) {
        if (!m.userData.__ramp0) Object.defineProperty(m.userData, '__ramp0', {value: m.gradientMap, writable: true, configurable: true, enumerable: false});
        m.gradientMap = ramp; m.needsUpdate = true; } }
    const want = inkFree(m) ? NO_INK : INK;
    if (m.userData.outlineParameters !== want) Object.defineProperty(m.userData, 'outlineParameters', {value: want, writable: true, configurable: true, enumerable: false});
    if (m.map) { if (skinned) skinTex.add(m.map); else if (paintOn && m.isMeshToonMaterial && !m.transparent && !(m.alphaTest > 0)) flattenTex(m.map); }
  }
  const flatOf = new WeakMap();   // geometry -> true when it is a card / sheet (thinnest side < 3 % of the longest)
  function flat(g) { let f = flatOf.get(g); if (f !== undefined) return f; if (!g.boundingBox) g.computeBoundingBox();
    const v = g.boundingBox.getSize(new THREE.Vector3()), a = [v.x, v.y, v.z].sort((p, q) => p - q); f = !(a[2] > 0) || a[0] < a[2] * .03; flatOf.set(g, f); return f; }
  function visit(o) {
    if (o.isHemisphereLight || o.isDirectionalLight) { lights.set(o, o.intensity); return; }   // leaned just for this frame's draw (render)
    if (!o.isMesh || !o.material) return;
    if (o.userData.noInk === undefined) { const m0 = Array.isArray(o.material) ? o.material[0] : o.material;   // a two-sided sheet (ground patch, road, leaf card):
      o.userData.noInk = !!(m0 && m0.side === THREE.DoubleSide && o.geometry && flat(o.geometry)); }        // its hull would be a black slab
    let mine = origOf.get(o);
    if (mine && o.material !== mine.twin) { origOf.delete(o); mine = null; }   // the game put its own material on since: keep that one
    const mats = Array.isArray(o.material) ? o.material : null;
    if (mine) { const src = mine.orig; if (mats) mats.forEach((t, i) => { if (t !== src[i]) sync(t, src[i]); }); else sync(o.material, src); }
    else if (mats ? mats.some(solidLit) : solidLit(o.material)) {
      const twin = mats ? mats.map(m => solidLit(m) ? toonCopy(m) : m) : toonCopy(o.material);
      origOf.set(o, {orig: o.material, twin}); o.material = twin; }
    const sk = !!o.isSkinnedMesh; (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => prep(m, sk)); }
  function undo(sc) {   // filter off: originals back (only where the mesh still wears our twin), game ramps and lights back
    sc.traverse(o => { const mine = origOf.get(o); if (mine) { if (o.material === mine.twin) o.material = mine.orig; origOf.delete(o); }
      if (!o.isMesh || !o.material) return; (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => {
        if (m.userData.__ramp0 && m.gradientMap === ramp) { m.gradientMap = m.userData.__ramp0; m.needsUpdate = true; } seen.delete(m); }); });
    lights.clear(); unpaint(); }

  function render(sc, cm) {
    const want = settings.anime !== false;
    if (want !== on) { on = want; if (!on) undo(sc); }
    if (!on || typeof THREE.OutlineEffect !== 'function') { renderer.render(sc, cm); return; }
    const wp = settings.animePaint !== false; if (wp !== paintOn) { paintOn = wp; if (!wp) unpaint(); }
    setRamp();
    sc.traverse(visit);   // every frame (OutlineEffect walks the scene twice anyway): a new mesh is ready before its first outline is drawn
    const k = (settings.animeInkPct == null ? 100 : settings.animeInkPct) / 100;
    if (k <= 0) { draw(() => renderer.render(sc, cm)); return; }
    if (!effect) effect = new THREE.OutlineEffect(renderer, {defaultThickness: .0032, defaultColor: [.03, .03, .06]});   // keepAlive off: unused outline materials freed after 60 frames
    effect.thickness = .0032 * k;
    draw(() => effect.render(sc, cm)); }
  function draw(go) {   // the light lean only for this draw, then the game's own values back
    for (const [l, v] of lights) l.intensity = v * (l.isHemisphereLight ? HEMI_K : SUN_K);
    try { go(); } finally { for (const [l, v] of lights) l.intensity = v; lights.clear(); } }

  return {render, ramp, get on() { return on; }, get painted() { return painted.size; }};
})();

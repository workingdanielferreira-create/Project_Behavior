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
   - bodies (every skinned mesh: fighters, creatures) are painted like anime characters: a dark suit / hair colour is lifted to a
     readable base (hue kept) so its 3 tones show instead of three near-blacks, plus a thin light rim on the sun side
     (Settings > Anime body lift %, Anime rim %; 0 = the body's own colour, no rim)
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
    if (skinTex.has(tex) || tex.isDataTexture || tex.isCompressedTexture || tex.isVideoTexture) return;
    if (texOrig.has(tex)) {   // already painted: the game redrew its own canvas since (needsUpdate) -> paint it again, a few times at most
      if (!painted.has(tex) || tex.version === tex.__pbVer) return;
      const src = texOrig.get(tex); if (!src || (tex.__pbN = (tex.__pbN || 0) + 1) > 3) { if (src) tex.image = src; painted.delete(tex); tex.needsUpdate = true; return; }   // a live canvas: left as the game draws it
      tex.image = src; texOrig.delete(tex); painted.delete(tex); }
    const im = tex.image;   // loaded pictures and the game's own drawn world canvases (labels / HUD sit on unlit materials, never here)
    if (!im || !((typeof ImageBitmap !== 'undefined' && im instanceof ImageBitmap) || (typeof HTMLImageElement !== 'undefined' && im instanceof HTMLImageElement) ||
      (typeof HTMLCanvasElement !== 'undefined' && im instanceof HTMLCanvasElement))) return;
    if (!(im.width >= 128 && im.height >= 128) || im.complete === false) return;
    try {
      const sh0 = im.width >= 512 ? 4 : 3, sw = Math.max(8, im.width >> sh0), shh = Math.max(8, im.height >> sh0), sm = document.createElement('canvas'); sm.width = sw; sm.height = shh;
      const gs = sm.getContext('2d'); gs.imageSmoothingEnabled = true; gs.imageSmoothingQuality = 'high'; gs.drawImage(im, 0, 0, sw, shh);   // 1/8: photo detail averaged away
      const w = Math.max(16, im.width >> 1), h = Math.max(16, im.height >> 1), c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.filter = 'blur(' + Math.max(1, w >> 7) + 'px)'; g.drawImage(sm, 0, 0, w, h); g.filter = 'none';   // back up to 1/2 (blurred: no square cells), then stepped: crisp paint edges
      const D = g.getImageData(0, 0, w, h), d = D.data, Q = 40;
      for (let i = 0; i < d.length; i += 4) { const v = Math.max(d[i], d[i + 1], d[i + 2]); if (v <= 0) continue;   // brightness in steps, hue kept
        const k = Math.max(Q * .5, Math.round(v / Q) * Q) / v; d[i] = Math.min(255, d[i] * k); d[i + 1] = Math.min(255, d[i + 1] * k); d[i + 2] = Math.min(255, d[i + 2] * k); }
      g.putImageData(D, 0, 0); texOrig.set(tex, im); tex.image = c; tex.needsUpdate = true; tex.__pbVer = tex.version; painted.add(tex);
    } catch (e) { texOrig.set(tex, null); }   // a texture we may not read (cross-origin): left as it is
  }
  const colOrig = new WeakMap(), colPainted = new Set();   // Anime paint on vertex colours (planet land, mountains, rock): facet mottle blended away (no colour steps: on facets they made a stair of triangles)
  function flattenColors(o) {
    const g = o.geometry, a = g && g.attributes && g.attributes.color, m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!a || !m || !m.vertexColors || m.userData.pbKeepColors || colOrig.has(a) || !a.array || a.array.length > 3e6) return;
    if (!(a.array instanceof Float32Array) || a.itemSize < 3) { colOrig.set(a, null); return; }   // packed colours: left as they are
    const src = a.array, keep = src.slice(), n = a.itemSize; let dirty = false;
    const pos = g.attributes.position;
    if (!m.map && pos && pos.count === a.count && pos.count < 1e6) { paintRegions(g, src, n, pos); dirty = true; }
    colOrig.set(a, keep); if (dirty) a.needsUpdate = true; else { colOrig.set(a, null); return; } colPainted.add(a); a.__pbVer = a.version; }
  // Anime paint on a plain vertex-painted mesh (planet land, mountains, rock): the mesh's own colours are gathered into a small
  // palette (k-means, its design colours: grass, dirt, orange rock, lilac rock, snow ...), every facet takes the palette colour most
  // of its neighbours have when it is a lone speck, so the facets read as flat paint in the design's own colours (no blur, no noise)
  function paintRegions(g, src, n, pos) {
    const N = pos.count, idx = g.index ? g.index.array : null, T = (idx ? idx.length : N) / 3 | 0, P = pos.array, ps = pos.itemSize;
    if (T < 2) return;
    const corner = t => idx ? [idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]] : [t * 3, t * 3 + 1, t * 3 + 2];
    const fc = new Float32Array(T * 3);   // facet colours
    for (let t = 0; t < T; t++) { const c = corner(t); for (let ch = 0; ch < 3; ch++) fc[t * 3 + ch] = (src[c[0] * n + ch] + src[c[1] * n + ch] + src[c[2] * n + ch]) / 3; }
    const K = Math.min(12, T), cen = new Float32Array(K * 3), lab = new Uint8Array(T), step = Math.max(1, T / 20000 | 0);
    { const dmin = new Float32Array(Math.ceil(T / step)).fill(1e9); cen.set(fc.subarray(0, 3), 0);   // farthest-point seeds: every distinct design colour gets one
      for (let k = 1; k < K; k++) { let bt = 0, bd = -1;
        for (let t = 0, j = 0; t < T; t += step, j++) { const dr = fc[t * 3] - cen[(k - 1) * 3], dg = fc[t * 3 + 1] - cen[(k - 1) * 3 + 1], db = fc[t * 3 + 2] - cen[(k - 1) * 3 + 2];
          const d = Math.min(dmin[j], dr * dr + dg * dg + db * db); dmin[j] = d; if (d > bd) { bd = d; bt = t; } }
        cen.set(fc.subarray(bt * 3, bt * 3 + 3), k * 3); } }
    const near = t => { let b = 0, bd = 1e9; for (let k = 0; k < K; k++) { const dr = fc[t * 3] - cen[k * 3], dg = fc[t * 3 + 1] - cen[k * 3 + 1], db = fc[t * 3 + 2] - cen[k * 3 + 2], d = dr * dr + dg * dg + db * db; if (d < bd) { bd = d; b = k; } } return b; };
    for (let it = 0; it < 8; it++) {   // k-means on a sample of facets
      const acc = new Float32Array(K * 4);
      for (let t = 0; t < T; t += step) { const k = near(t); acc[k * 4] += fc[t * 3]; acc[k * 4 + 1] += fc[t * 3 + 1]; acc[k * 4 + 2] += fc[t * 3 + 2]; acc[k * 4 + 3]++; }
      for (let k = 0; k < K; k++) if (acc[k * 4 + 3]) for (let ch = 0; ch < 3; ch++) cen[k * 3 + ch] = acc[k * 4 + ch] / acc[k * 4 + 3]; }
    for (let i = 0; i < K; i++) for (let j = i + 1; j < K; j++) {   // centres closer than a shade apart are one colour (no two-green checkerboard)
      const dr = cen[i * 3] - cen[j * 3], dg = cen[i * 3 + 1] - cen[j * 3 + 1], db = cen[i * 3 + 2] - cen[j * 3 + 2];
      if (dr * dr + dg * dg + db * db < .05 * .05) cen.copyWithin(j * 3, i * 3, i * 3 + 3); }
    for (let t = 0; t < T; t++) lab[t] = near(t);
    if (!g.boundingSphere) g.computeBoundingSphere(); const q = 2000 / Math.max(1e-6, g.boundingSphere.radius), O = g.boundingSphere.center;
    const key = new Map(), grp = new Int32Array(N); let G = 0;   // corners at one spot = one group (facets of flat-shaded meshes share no vertices)
    for (let i = 0; i < N; i++) { const k = ((Math.round((P[i * ps] - O.x) * q) + 2048) * 4096 + Math.round((P[i * ps + 1] - O.y) * q) + 2048) * 4096 + Math.round((P[i * ps + 2] - O.z) * q) + 2048;
      let id = key.get(k); if (id === undefined) { id = G++; key.set(k, id); } grp[i] = id; }
        const votes = new Uint16Array(G * K), vote = () => { votes.fill(0);
      for (let t = 0; t < T; t++) { const c = corner(t); for (let j = 0; j < 3; j++) { const v = grp[c[j]] * K + lab[t]; if (votes[v] < 65535) votes[v]++; } } };
    vote();   // lone specks take the colour most of their neighbours (facets sharing a corner) have; its own colour counts extra, so the pattern stays
    for (let t = 0; t < T; t++) { const c = corner(t); let b = lab[t], bv = -1;
      for (let k = 0; k < K; k++) { const v = votes[grp[c[0]] * K + k] + votes[grp[c[1]] * K + k] + votes[grp[c[2]] * K + k] + (k === lab[t] ? 3 : 0); if (v > bv) { bv = v; b = k; } }
      lab[t] = b; }
    if (!idx) { for (let t = 0; t < T; t++) { const k = lab[t]; for (let j = 0; j < 3; j++) for (let ch = 0; ch < 3; ch++) src[(t * 3 + j) * n + ch] = cen[k * 3 + ch]; } return; }
    vote();   // shared vertices (indexed mesh): each vertex takes the colour most facets round it have, not whichever facet wrote last
    for (let i = 0; i < N; i++) { const o = grp[i] * K; let b = 0, bv = -1; for (let k = 0; k < K; k++) if (votes[o + k] > bv) { bv = votes[o + k]; b = k; }
      for (let ch = 0; ch < 3; ch++) src[i * n + ch] = cen[b * 3 + ch]; }
  }
  function unpaint() { for (const a of colPainted) { const k = colOrig.get(a); if (k && a.version === a.__pbVer) { a.array.set(k); a.needsUpdate = true; } colOrig.delete(a); } colPainted.clear(); for (const t of painted) { const im = texOrig.get(t); if (im) { t.image = im; t.needsUpdate = true; } texOrig.delete(t); } painted.clear(); }

  const bodyU = {pbLift: {value: 1}, pbRim: {value: 1}}, bodyDone = new WeakSet();   // shared by every body material
  const LIFT_GLSL = `
    { float pbV = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)), pbT = .42;   // body lift: dark paint's VALUE raised, hue + saturation kept
      if (pbLift > 0. && pbV < pbT) { vec3 up = diffuseColor.rgb * min(pbT / max(pbV, .004), 4.);
        up += vec3(max(.16 - max(up.r, max(up.g, up.b)), 0.));                    // near-black (hair): a dark grey floor, still the darkest thing on the body
        diffuseColor.rgb = mix(diffuseColor.rgb, up, pbLift); } }
    #include <emissivemap_fragment>`;
  const RIM_GLSL = `
    #if NUM_DIR_LIGHTS > 0
    if (pbRim > 0.) { float pbF = 1. - abs(dot(normal, normalize(vViewPosition)));   // a hard light band on the edge that faces the sun
      float pbS = step(-.05, dot(normal, directionalLights[0].direction));
      outgoingLight += (diffuseColor.rgb * .7 + .10) * directionalLights[0].color * step(.66, pbF) * pbS * .45 * pbRim; }
    #endif
    gl_FragColor = vec4( outgoingLight, diffuseColor.a );`;
  function bodyPaint(m) {   // once per body material: lift + rim, read live from bodyU (0 when the filter is off: the body's own look)
    if (bodyDone.has(m) || !m.isMeshToonMaterial) return; bodyDone.add(m);
    const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey;
    m.onBeforeCompile = function (sh, r) { if (prev) prev.call(this, sh, r);
      if (!sh.fragmentShader.includes('#include <emissivemap_fragment>') || !sh.fragmentShader.includes('gl_FragColor = vec4( outgoingLight, diffuseColor.a );')) return;
      sh.uniforms.pbLift = bodyU.pbLift; sh.uniforms.pbRim = bodyU.pbRim;
      sh.fragmentShader = 'uniform float pbLift;\nuniform float pbRim;\n' + sh.fragmentShader
        .replace('#include <emissivemap_fragment>', LIFT_GLSL).replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );', RIM_GLSL); };
    m.customProgramCacheKey = function () { return (prevKey ? prevKey.call(this) : '') + '|pbAnimeBody'; };
    m.needsUpdate = true; }

  const groundU = {value: 0}, groundDone = new WeakSet(), GP_AT = 'paints flat: PB_FLAT';   // end of the marker line in groundpaint.js PAINT
  function groundPaint(m) {   // Anime paint on the ground-paint strokes (groundpaint.js: snow, cobbles, gravel ...): their photo grain and noise
    if (groundDone.has(m)) return; groundDone.add(m);   // pulled most of the way to the ground's own flat colour (read live: 0 = off)
    const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey;
    m.onBeforeCompile = function (sh, r) { if (prev) prev.call(this, sh, r); if (!sh.fragmentShader.includes(GP_AT)) return;
      sh.uniforms.pbFlat = groundU; sh.fragmentShader = 'uniform float pbFlat;\n' + sh.fragmentShader.replace(GP_AT, GP_AT + '\n  g = mix( g, uOwn, pbFlat );'); };
    m.customProgramCacheKey = function () { return (prevKey ? prevKey.call(this) : '') + '|pbAnimeGround'; };
    m.needsUpdate = true; }
  function prep(m, body, skinned) {   // shared ramp on the game's toon ramps (once), outline yes / no (every frame)
    if (!m) return;
    if (!seen.has(m)) { seen.add(m);
      if (m.isMeshToonMaterial && gameRamp(m.gradientMap) && !m.onBeforeCompile.toString().includes('gradientMap')) {
        if (!m.userData.__ramp0) Object.defineProperty(m.userData, '__ramp0', {value: m.gradientMap, writable: true, configurable: true, enumerable: false});
        m.gradientMap = ramp; m.needsUpdate = true; } }
    const want = inkFree(m) || (!body && !settings.animeSceneInk) ? NO_INK : INK;   // ink: characters and what they hold (Scenery outlines setting = everything)
    if (m.userData.outlineParameters !== want) Object.defineProperty(m.userData, 'outlineParameters', {value: want, writable: true, configurable: true, enumerable: false});
    if (body) bodyPaint(m); else if (m.userData.gp) groundPaint(m);
    if (m.map) { if (skinned) skinTex.add(m.map); else if (paintOn && m.isMeshToonMaterial && !m.transparent && !(m.alphaTest > 0)) flattenTex(m.map); }
  }
  const flatOf = new WeakMap();   // geometry -> true when it is a card / sheet (thinnest side < 3 % of the longest)
  function flat(g) { let f = flatOf.get(g); if (f !== undefined) return f; if (!g.boundingBox) g.computeBoundingBox();
    const v = g.boundingBox.getSize(new THREE.Vector3()), a = [v.x, v.y, v.z].sort((p, q) => p - q); f = !(a[2] > 0) || a[0] < a[2] * .03; flatOf.set(g, f); return f; }
  function thin(g) { if (!g.boundingBox) g.computeBoundingBox(); const v = g.boundingBox.getSize(new THREE.Vector3()), a = [v.x, v.y, v.z].sort((p, q) => p - q);
    return !(a[2] > 0) || a[1] < a[2] * .08; }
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
    let sk = o.userData.pbBody;   // a body, or carried by one (weapon on a hand bone): painted as body; worked out once per mesh
    if (sk === undefined) { sk = !!o.isSkinnedMesh; if (!sk) for (let q = o.parent; q; q = q.parent) if (q.isBone) { sk = true; break; }
      Object.defineProperty(o.userData, 'pbBody', {value: sk, writable: true, configurable: true, enumerable: false});
      if (sk && !o.isSkinnedMesh && o.geometry && thin(o.geometry)) o.userData.noInk = true; }   // a thin blade / shaft: its hull is only scribble
    if (paintOn && !sk) flattenColors(o);
    (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => prep(m, sk, !!o.isSkinnedMesh)); }
  function undo(sc) {   // filter off: originals back (only where the mesh still wears our twin), game ramps and lights back
    sc.traverse(o => { const mine = origOf.get(o); if (mine) { if (o.material === mine.twin) o.material = mine.orig; origOf.delete(o); }
      if (!o.isMesh || !o.material) return; (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => {
        if (m.userData.__ramp0 && m.gradientMap === ramp) { m.gradientMap = m.userData.__ramp0; m.needsUpdate = true; } seen.delete(m); }); });
    lights.clear(); unpaint(); bodyU.pbLift.value = bodyU.pbRim.value = 0; groundU.value = 0; }

  function render(sc, cm) {
    const want = settings.anime !== false;
    if (want !== on) { on = want; if (!on) undo(sc); }
    if (!on || typeof THREE.OutlineEffect !== 'function') { renderer.render(sc, cm); return; }
    const wp = settings.animePaint !== false; if (wp !== paintOn) { paintOn = wp; if (!wp) unpaint(); }
    setRamp();
    bodyU.pbLift.value = Math.max(0, Math.min(100, settings.animeLiftPct == null ? 100 : settings.animeLiftPct)) / 100;
    bodyU.pbRim.value = Math.max(0, Math.min(200, settings.animeRimPct == null ? 100 : settings.animeRimPct)) / 100;
    groundU.value = paintOn ? .85 : 0;
    sc.traverse(visit);   // every frame (OutlineEffect walks the scene twice anyway): a new mesh is ready before its first outline is drawn
    const k = (settings.animeInkPct == null ? 100 : settings.animeInkPct) / 100;
    if (k <= 0) { draw(() => renderer.render(sc, cm), sc); return; }
    if (!effect) effect = new THREE.OutlineEffect(renderer, {defaultThickness: .0032, defaultColor: [.03, .03, .06]});   // keepAlive off: unused outline materials freed after 60 frames
    effect.thickness = .0032 * k;
    draw(() => effect.render(sc, cm), sc); }
  function draw(go, sc0) {   // the light lean only for this draw, then the game's own values back
    for (const [l, v] of lights) l.intensity = v * (l.isHemisphereLight ? HEMI_K : SUN_K);
    const au = sc0 && sc0.autoUpdate; if (au) { sc0.updateMatrixWorld(); sc0.autoUpdate = false; }   // the outline is a second pass: positions worked out once for both
    try { go(); } finally { if (au) sc0.autoUpdate = true; for (const [l, v] of lights) l.intensity = v; lights.clear(); } }

  return {render, ramp, get on() { return on; }, get painted() { return painted.size; }};
})();

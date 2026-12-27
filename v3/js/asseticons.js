'use strict';
/* asseticons.js: the pictures on World Studio 3D's Asset painter tiles (Daniel 2026-12-26: "a picture of what they are as
   icons"). Each asset is drawn small from the REAL thing it paints: trees, rocks, columns, props, buildings and kit models
   are the meshes js/worldpaint.js makes (mesh()), land shapes and landforms are a little patch of ground raised by the
   same ops the brush lays down (preview()), regions are a patch of their ground with the things that make them, ground
   cover is a tuft of its pieces. One small offscreen renderer, a few pictures at a time while the page is idle, every
   tile of the list (the ones on screen first), art packs loaded in the background; cached per asset (and per planet theme for "this planet's art"). Page globals: world, renderer. */
window.AIcons = (() => {
  const SZ = 160, WP = WorldPaint, cache = new Map(), wanted = new Map(), artWait = [];   // key -> data URL / null (no art yet); key -> [img]
  let R = null, scene = null, cam = null, busy = false, io = null;
  function setup() { if (R) return true; try {
      R = new THREE.WebGLRenderer({antialias: true, alpha: true, preserveDrawingBuffer: true}); R.setPixelRatio(1); R.setSize(SZ, SZ, false);
      // a lost graphics context (GPU reset, too many contexts) would leave every later picture blank: start a new renderer
      R.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); const r = R; R = null; try { r.dispose(); } catch (x) {} retry(); setTimeout(redo, 500); });
      if (typeof renderer !== 'undefined') { R.outputEncoding = renderer.outputEncoding; R.toneMapping = renderer.toneMapping; R.toneMappingExposure = renderer.toneMappingExposure; }
      scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(28, 1, .05, 5000);
      scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f99, .75)); const sun = new THREE.DirectionalLight(0xffffff, .9); sun.position.set(3, 5, 2); scene.add(sun);
      return true; } catch (e) { R = null; return false; } }
  // the key a picture is cached under: assets that take this planet's art change with the planet's theme
  const keyOf = d => d.id + (d.theme || d.kind === 'land' || d.kind === 'tool' || d.kind === 'path' || d.kind === 'growth' || d.kind === 'fence' && !d.kits ? '' : '|' + (world && world.theme || '') + (world && world.kitsOn && world.kitTheme && world.kitTheme() ? '+art' : ''));
  const toon = (col, o) => new THREE.MeshToonMaterial(Object.assign({color: col, gradientMap: world && world.grad}, o || {}));
  // frame the camera on obj (seen from the front-right, a little above) and take the picture
  function shoot(obj, tilt) { scene.add(obj); obj.updateMatrixWorld(true); const box = new THREE.Box3().setFromObject(obj); scene.remove(obj);
    if (box.isEmpty()) return null; const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3()), rad = Math.max(.05, s.length() / 2);
    const dir = new THREE.Vector3(1, tilt == null ? .75 : tilt, 1.35).normalize(), dist = rad / Math.sin(cam.fov / 2 * Math.PI / 180) * 1.02;
    cam.position.copy(c).addScaledVector(dir, dist); cam.near = dist / 50; cam.far = dist * 4; cam.lookAt(c); cam.updateProjectionMatrix();
    scene.add(obj); R.setClearColor(0x000000, 0); R.render(scene, cam); scene.remove(obj);
    if (R.getContext().isContextLost()) return null;   // a blank picture: not kept (one() sees no R once the loss event is in)
    return R.domElement.toDataURL('image/png'); }
  const free = obj => obj.traverse(o => { if (o.userData.iconOwn) { o.geometry && o.geometry.dispose(); o.material && o.material.dispose(); } });
  const own = m => { m.userData.iconOwn = true; return m; };
  function disk(rad, col) { const m = own(new THREE.Mesh(new THREE.CircleGeometry(rad, 40), toon(new THREE.Color(col).multiplyScalar(.8)))); m.rotation.x = -Math.PI / 2; m.position.y = -.01; return m; }
  // one fixed set of ground colours, so the pictures read the same on every planet look (ice, lava ...); the things
  // themselves keep their own colours
  const FIX = {ground: [0x6aa84a], grass: [0x7cc957, 0x5aa845], rock: [0x8a8c98], crystal: [0x7fe3ff], dirt: 0x7a5c3a, water: 0x2f8fd0};
  const pal = () => FIX;

  /* ---------------- things: the very mesh worldpaint.js paints */
  function thing(d, onGround) { const m = WP.mesh(world, d.id); if (!m || !m.g) return null; const g = new THREE.Group(); g.add(m.g);
    if (onGround !== false) g.add(disk(Math.max(.4, (m.r || 1) * 1.25), pal().ground[0])); return g; }
  /* ---------------- land: a patch of ground raised by the brush's own ops */
  const ss = k => k * k * (3 - 2 * k);
  function heightAt(P, u) { let h = 0; const R0 = P.R;
    let gH = NaN, gC = -1, gE = 0;   // shaped blobs (Land depth / Water brushes): world3d.js shapedE, joined like there
    for (const [c, rad, H, sh] of P.blobs) { if (sh >= 10) { const e = World3D.shapedE(u.x, u.y, u.z, c.x, c.y, c.z, rad, sh, R0), k = Math.floor(sh);
        if (H === gH && k === gC) { if (e > gE) { h += H * (e - gE); gE = e; } } else { gH = H; gC = k; gE = e; h += H * e; } continue; }
      gH = NaN; const d = c.distanceTo(u) * R0; if (d >= rad) continue; const e = ss(1 - d / rad); h += H * (sh === 1 ? e : Math.pow(e, sh)); }
    for (const pass of [0, 2, 1, 3]) for (const [a, b, w, hA, hB, m] of P.strips) { if (m !== pass) continue;
      const ab = b.clone().sub(a), ll = ab.lengthSq(), q = ll > 0 ? Math.max(0, Math.min(1, u.clone().sub(a).dot(ab) / ll)) : 0, d = a.clone().addScaledVector(ab, q).distanceTo(u) * R0; if (d >= w) continue;
      const v = hA + (hB - hA) * q;
      if (m === 0) h += v * ss(1 - d / w); else if (m === 2) h += (v - h) * ss(Math.min(1, (1 - d / w) / .25)); else if (h > v) h += (v - h) * ss(Math.min(1, (1 - d / w) / .6)); }
    return h; }
  function land(P, extra) { const R0 = P.R; let E = 4, top = 0, low = 0;
    const reach = (c, r) => { E = Math.max(E, Math.hypot(c.x, c.z) * R0 + r); };
    P.blobs.forEach(([c, r]) => reach(c, r)); P.strips.forEach(([a, b, w]) => { reach(a, w); reach(b, w); }); E *= 1.04;
    const N = 56, pos = [], col = [], idx = [], hs = [], U = (x, z) => new THREE.Vector3(x / R0, 1, z / R0).normalize();
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) { const x = -E + 2 * E * i / N, z = -E + 2 * E * j / N, h = heightAt(P, U(x, z)); hs.push(h); top = Math.max(top, h); low = Math.min(low, h); pos.push(x, h, z); }
    const ex = Math.max(1, Math.min(4, E * .5 / Math.max(.5, top - low))); for (let i = 1; i < pos.length; i += 3) pos[i] *= ex; top *= ex; low *= ex; for (let i = 0; i < hs.length; i++) hs[i] *= ex;   // flat shapes made readable
    const pl = pal(), cg = new THREE.Color(pl.ground[0]), cr = new THREE.Color((pl.rock || [0x8a8c98])[0]), cd = new THREE.Color(pl.dirt || 0x7a5c3a), cs = new THREE.Color(0xf2f5fa), c = new THREE.Color();
    const span = Math.max(1, top - low);
    hs.forEach(h => { if (h < -.3) c.copy(cg).lerp(cd, Math.min(1, -h / Math.max(1, -low) + .25)); else c.copy(cg).lerp(cr, Math.min(1, Math.max(0, (h - span * .25) / (span * .5))));
      if (top > 6 && h > top * .82) c.lerp(cs, .85); col.push(c.r, c.g, c.b); });
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const a = i * (N + 1) + j, b = a + N + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    const g = new THREE.Group(); g.add(own(new THREE.Mesh(geo, new THREE.MeshToonMaterial({color: 0xa0a0a0, vertexColors: true, gradientMap: world && world.grad}))));
    // lakes: the basin's water at about where it settles
    for (const v of P.lakes || []) { const c0 = v.reduce((a, b) => a.add(b.c), new THREE.Vector3()).normalize(); let capM = 0; for (const b of v) capM = Math.max(capM, c0.angleTo(b.c) * R0 + b.r);
      let floor = Infinity, rim = Infinity; for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2, x = c0.x * R0, z = c0.z * R0;
        rim = Math.min(rim, heightAt(P, U(x + Math.cos(a) * capM, z + Math.sin(a) * capM))); floor = Math.min(floor, heightAt(P, U(x + Math.cos(a) * capM * .3, z + Math.sin(a) * capM * .3))); }
      floor = Math.min(floor, heightAt(P, c0)); if (rim - floor < .3) continue;
      const wm = own(new THREE.Mesh(new THREE.CircleGeometry(capM * .92, 40), new THREE.MeshBasicMaterial({color: pl.water || 0x2f8fd0, transparent: true, opacity: .85})));
      wm.rotation.x = -Math.PI / 2; wm.position.set(c0.x * R0, (floor + (rim - floor) * .8) * ex, c0.z * R0); g.add(wm); }
    if (extra) extra(g, E);
    return g; }
  /* ---------------- regions: their ground + what stands there */
  const REG = {village: [0xa38c69, ['build:house', 'build:tower_house']], city: [0x9b9a95, ['build:city_tower', 'build:city_block']], farm: [0x94a05c, ['build:house'], 'rows'],
    swamp: [0x4b5631, ['tree:nature:round', 'tree:nature:dead'], 'water'], desert: [0xdcbd7c, ['tree:dunes:pine', 'boulder'], 'dunes'], cave: [0x7a6a5a, [], 'cave']};
  function region(d) { if (!WP.kitsReady(d)) return null; const key = d.type === 'urban' ? d.style : d.type === 'rural' ? 'farm' : d.type, spec = REG[key]; if (!spec) return null;
    if (key === 'cave') { const P = WP.preview('land:massif'); if (!P) return null; return land(P, (g, E) => { const m = own(new THREE.Mesh(new THREE.CircleGeometry(E * .14, 24), new THREE.MeshBasicMaterial({color: 0x15121a})));
        m.position.set(E * .42, E * .1, E * .42); m.lookAt(E * 2, E * .25, E * 2); g.add(m); }); }
    const g = new THREE.Group(), rad = 10; g.add(disk(rad, spec[0]));
    if (spec[2] === 'rows') for (let k = -2; k <= 2; k++) { const r = own(new THREE.Mesh(new THREE.PlaneGeometry(rad * 1.3, rad * .18), toon(k % 2 ? 0xd8b850 : 0x7a5c3a))); r.rotation.x = -Math.PI / 2; r.position.set(rad * .1, 0, k * rad * .3); g.add(r); }
    if (spec[2] === 'water') { const w = own(new THREE.Mesh(new THREE.CircleGeometry(rad * .6, 32), new THREE.MeshBasicMaterial({color: 0x3c5a4a}))); w.rotation.x = -Math.PI / 2; w.position.set(rad * .15, .02, rad * .1); g.add(w); }
    if (spec[2] === 'dunes') for (let k = -1; k <= 1; k++) { const s = own(new THREE.Mesh(new THREE.SphereGeometry(rad * .45, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), toon(0xc9a463))); s.scale.set(1.6, .25, .6); s.position.set(k * rad * .3, 0, k * rad * .45 - rad * .1); g.add(s); }
    const spots = [[-.35, -.2], [.35, .25], [.05, .45]];
    spec[1].forEach((id, i) => { const m = WP.mesh(world, id); if (!m || !m.g) return; const bs = new THREE.Box3().setFromObject(m.g).getSize(new THREE.Vector3());
      const sc = rad * (i ? .75 : 1) / Math.max(.3, bs.y, Math.max(bs.x, bs.z) * 1.2); m.g.scale.multiplyScalar(sc); m.g.position.set(spots[i][0] * rad, 0, spots[i][1] * rad); m.g.rotation.y = i * 1.3; g.add(m.g); });
    return g; }
  /* ---------------- ground cover: a tuft of its pieces */
  function cover(d) { const g = new THREE.Group(), rad = 1.4, pl = pal(); g.add(disk(rad, pl.ground[0]));
    let list = d.list, theme = d.theme; if (!list && d.sub !== 'crystals' && world && world.kitsOn && world.kitTheme) { const KT = world.kitTheme(), G = KT && KT[d.sub]; if (G && G.list.length) { list = G.list.slice(0, 4); theme = world.theme; } }
    const parts = list && typeof EnvKits !== 'undefined' ? list.map(e => EnvKits.partOf(theme, e)).filter(Boolean).slice(0, 4) : [];
    if (list && d.kits && !WP.kitsReady(d)) return null;
    const spots = []; for (let k = 0; k < 9; k++) { const a = k * 2.4, r = Math.sqrt((k + .5) / 9) * rad * .8; spots.push([Math.cos(a) * r, Math.sin(a) * r]); }
    if (parts.length) spots.forEach(([x, z], k) => { const p = parts[k % parts.length], ph = Math.max(.02, p.box.max.y - p.box.min.y), wd = Math.max(.02, p.box.max.x - p.box.min.x, p.box.max.z - p.box.min.z);
      const b = EnvKits.build(world, p, (d.wide ? .55 / wd : .55 / ph) * (.8 + (k % 3) * .15), {tint: ((world.cfg.kits || {}).tint_pct || 0) / 100}); b.g.position.set(x, 0, z); b.g.rotation.y = k; g.add(b.g); });
    else { const kind = d.sub === 'stones' ? 'stones' : d.sub === 'crystals' ? 'crystals' : 'grass';
      const geo = own(new THREE.Mesh(kind === 'grass' ? new THREE.ConeGeometry(.06, .45, 4) : kind === 'stones' ? new THREE.DodecahedronGeometry(.16, 0) : new THREE.OctahedronGeometry(.16, 0),
        kind === 'crystals' ? new THREE.MeshBasicMaterial({color: pl.crystal[0]}) : toon(kind === 'grass' ? pl.grass[0] : pl.rock[0])));
      spots.forEach(([x, z], k) => { const m = geo.clone(); m.userData.iconOwn = false; m.position.set(x, kind === 'grass' ? .2 : .06, z); if (kind === 'stones') m.scale.set(1.2, .6, 1); if (kind === 'crystals') m.scale.set(1, 1.8, 1); m.rotation.set(0, k, kind === 'crystals' ? (k % 3 - 1) * .3 : 0); g.add(m); });
      g.add(geo); geo.visible = false; }
    return g; }
  /* ---------------- tools: drawn flat */
  function flat(d) { const c = document.createElement('canvas'); c.width = c.height = SZ; const x = c.getContext('2d'); x.translate(SZ / 2, SZ / 2); x.scale(SZ / 112, SZ / 112);   // drawn on a 112 px layout
    if (d.id === 'erase') { x.rotate(-.6); x.fillStyle = '#ff7a96'; x.fillRect(-34, -16, 46, 32); x.fillStyle = '#e8edf7'; x.fillRect(12, -16, 22, 32); x.strokeStyle = '#2b3048'; x.lineWidth = 3; x.strokeRect(-34, -16, 68, 32); }
    else { x.strokeStyle = '#2b3048'; x.lineWidth = 3; [[-22, -6], [6, -6], [-8, -30]].forEach(([a, b], k) => { x.fillStyle = ['#7fd3ff', '#ffc86b', '#9be37a'][k]; x.fillRect(a, b, 24, 24); x.strokeRect(a, b, 24, 24); });
      x.fillStyle = '#2b3048'; x.font = 'bold 26px sans-serif'; x.textAlign = 'center'; x.fillText('?', 18, 44); }
    return c.toDataURL('image/png'); }
  // a path: a patch of grass with a curving path of its texture across it (null until the picture is in)
  function pathPic(d) { const tex = WP.groundTex(d.tex); if (!tex) return null; const im = tex.image; if (!(im && (im.naturalWidth || im.width))) return null;
    const c = document.createElement('canvas'); c.width = c.height = SZ; const x = c.getContext('2d'), m = SZ / 2;
    x.save(); x.beginPath(); x.ellipse(m, m * 1.08, m * .92, m * .7, 0, 0, 7); x.clip();
    x.fillStyle = '#5f9a45'; x.fillRect(0, 0, SZ, SZ); x.fillStyle = 'rgba(40,80,30,.35)'; for (let i = 0; i < 90; i++) x.fillRect((i * 53) % SZ, (i * 97) % SZ, 3, 3);
    x.beginPath(); x.moveTo(-10, SZ * .95); x.bezierCurveTo(SZ * .3, SZ * .7, SZ * .45, SZ * .45, SZ + 10, SZ * .38); x.lineTo(SZ + 10, SZ * .38 - SZ * .3); x.bezierCurveTo(SZ * .4, SZ * .12, SZ * .2, SZ * .4, -10, SZ * .55); x.closePath();
    x.save(); x.clip(); const p = x.createPattern(im, 'repeat'); const k = .3; p.setTransform && p.setTransform(new DOMMatrix().scale(k, k)); x.fillStyle = p; x.fillRect(0, 0, SZ, SZ); x.restore();
    x.restore(); x.lineWidth = 3; x.strokeStyle = 'rgba(20,24,40,.7)'; x.beginPath(); x.ellipse(m, m * 1.08, m * .92, m * .7, 0, 0, 7); x.stroke();
    return c.toDataURL('image/png'); }
  // caves, tunnels and running water: a cut through the ground, the way a side view shows them
  function cutPic(d) { const c = document.createElement('canvas'); c.width = c.height = SZ; const x = c.getContext('2d'), S0 = SZ / 100, id = d.id; x.scale(S0, S0); x.lineJoin = x.lineCap = 'round';
    const line = (f, col, w) => { x.beginPath(); f(); x.lineWidth = w || 2.5; x.strokeStyle = col || '#1c2036'; x.stroke(); };
    const hill = id === 'cave:hole', top = () => { x.moveTo(4, 88); if (hill) { x.lineTo(4, 74); x.lineTo(18, 72); x.bezierCurveTo(34, 60, 40, 14, 62, 12); x.bezierCurveTo(80, 12, 88, 40, 96, 48); } else { x.lineTo(4, 34); x.bezierCurveTo(30, 28, 66, 38, 96, 32); } x.lineTo(96, 88); x.closePath(); };
    const rock = x.createLinearGradient(0, 10, 0, 90); rock.addColorStop(0, '#8d7f78'); rock.addColorStop(1, '#4d4653');
    x.beginPath(); top(); x.fillStyle = rock; x.fill(); x.save(); x.clip(); line(() => { top(); }, '#6fb04c', 12);
    const hollow = f => { x.beginPath(); f(); x.fillStyle = '#1d1a2c'; x.fill(); line(f, '#d9b48a', 2.2); };
    if (hill) hollow(() => { x.moveTo(6, 73); x.lineTo(70, 73); x.bezierCurveTo(82, 72, 80, 50, 66, 50); x.lineTo(20, 52); });
    else if (id === 'cave:tunnel') hollow(() => { x.moveTo(8, 22); x.lineTo(34, 24); x.bezierCurveTo(48, 40, 56, 50, 96, 50); x.lineTo(96, 72); x.bezierCurveTo(50, 74, 34, 58, 8, 30); });
    else if (id === 'cave:cavern') { hollow(() => { x.moveTo(14, 78); x.bezierCurveTo(12, 44, 34, 46, 50, 45); x.bezierCurveTo(70, 45, 88, 48, 86, 78); x.closePath(); }); [[34, 78, 9], [66, 78, 12]].forEach(([a, b, h]) => { x.beginPath(); x.moveTo(a - 4, b); x.lineTo(a, b - h); x.lineTo(a + 5, b); x.fillStyle = '#7fe3ff'; x.fill(); }); }
    else if (id === 'cave:shaft') hollow(() => { x.moveTo(36, 20); x.lineTo(38, 78); x.lineTo(62, 78); x.lineTo(64, 20); });
    else if (id === 'water:fill' || id === 'water:lavafill') { const pit = () => { x.moveTo(14, 26); x.bezierCurveTo(22, 50, 26, 80, 50, 80); x.bezierCurveTo(74, 80, 78, 50, 86, 26); }; x.beginPath(); pit(); x.closePath(); x.fillStyle = '#bfe3f5'; x.fill(); x.save(); x.beginPath(); pit(); x.closePath(); x.clip(); x.fillStyle = '#2f95dc'; x.fillRect(0, 46, 100, 50); x.restore();
      line(() => { x.moveTo(21, 46); x.lineTo(79, 46); }, '#ffffff', 3); line(() => { x.moveTo(50, 40); x.lineTo(50, 10); x.moveTo(42, 20); x.lineTo(50, 10); x.lineTo(58, 20); }, '#2f95dc', 4); line(pit, '#d9b48a', 2.2); }
    else { x.beginPath(); x.moveTo(8, 20); x.lineTo(52, 20); x.lineTo(56, 44); x.bezierCurveTo(68, 60, 80, 70, 98, 72); x.lineTo(98, 10); x.lineTo(8, 10); x.fillStyle = '#bfe3f5'; x.fill();
      x.beginPath(); x.moveTo(12, 38); x.lineTo(54, 38); x.bezierCurveTo(68, 50, 78, 62, 98, 63); x.lineTo(98, 78); x.bezierCurveTo(74, 76, 62, 64, 52, 50); x.bezierCurveTo(40, 68, 18, 64, 12, 38); x.fillStyle = '#2f95dc'; x.fill();
      line(() => { x.moveTo(12, 38); x.lineTo(54, 38); x.bezierCurveTo(68, 50, 78, 62, 98, 63); }, '#ffffff', 3.5); line(() => { x.moveTo(60, 50); x.bezierCurveTo(70, 60, 80, 68, 92, 70); }, '#a9dcff', 2.2); }
    x.restore(); line(top, 'rgba(20,24,40,.85)', 2.5); return c.toDataURL('image/png'); }
  // the picture of asset d: a data URL, or null (its art is not in yet)
  function draw(d) {
    if (d.kind === 'tool' || d.pick) return flat(d);
    if (d.kind === 'path') return pathPic(d);
    if (d.kind === 'growth') return Growth3D.icon(d.id, SZ);
    if (d.kind === 'cave' || d.kind === 'fill' || d.run) return cutPic(d);
    if (!world || !setup()) return null;
    let obj = null;
    if (d.kind === 'land') { const P = WP.preview(d.id); if (P) obj = land(P); }
    else if (d.kind === 'region') obj = region(d);
    else if (d.kind === 'cover') obj = cover(d);
    else if (d.kind === 'item') { if (d.kits && !WP.kitsReady(d) && d.theme) return null; obj = thing(d); }
    else if (d.kind === 'fence' && typeof Fence3D !== 'undefined') { const m = Fence3D.mesh(world, d.id); if (!m) return null; obj = new THREE.Group(); obj.add(m.g); obj.add(disk(Math.max(1, m.r * 1.15), pal().ground[0])); obj.userData.after = m.free; }
    if (!obj) return null;
    try { return shoot(obj, d.kind === 'land' ? 1.05 : d.kind === 'region' ? 1.2 : null); } finally { free(obj); if (obj.userData.after) obj.userData.after(); }
  }
  /* ---------------- the queue: every tile of the list, the ones on screen first, a few at a time while the page is idle
     (Daniel 2026-12-26 "quite a few of them dont have icons": only tiles scrolled to were drawn, in arrival order) */
  const vis = new Set();   // tile pictures on screen now
  const mark = (imgs, c) => imgs.forEach(im => { const t = im.closest('.tile'); if (t) { t.classList.toggle('artwait', c === 'wait'); t.classList.toggle('artfail', c === 'fail'); } });
  function nextKey() { let first = null; for (const [k, imgs] of wanted) { if (first == null) first = k; if (imgs.some(im => vis.has(im))) return k; } return first; }
  function one() { const next = nextKey(); if (next == null) return false; const imgs = (wanted.get(next) || []).filter(im => im.isConnected); wanted.delete(next);
    const d = WP.def(imgs.length ? imgs[0].dataset.icon : ''); if (!d) return true;
    let url = null; try { url = draw(d); } catch (e) { console.warn('PB3 asset icon', d.id, e); }
    // its art is not loaded yet: ask for it, the picture follows when it is in (EnvKits.onLoad below)
    if (!url && d.kind === 'path') { mark(imgs, 'wait'); WP.groundTex(d.tex, ok => { if (ok) imgs.forEach(want); else mark(imgs, 'fail'); }); return true; }
    if (!url && d.kind === 'growth') { mark(imgs, 'wait'); Growth3D.tex(Growth3D.need(d), ok => { if (ok) imgs.forEach(want); else mark(imgs, 'fail'); }); return true; }
    if (!url && d.kits && !WP.kitsReady(d) && !WP.kitsFailed(d) && typeof EnvKits !== 'undefined') { artWait.push(...imgs); mark(imgs, 'wait');
      need(d.kits); return true; }   // the background loader fetches its packs next
    if (keyOf(d) !== next) { imgs.forEach(want); return true; }   // the planet changed meanwhile: draw it again under the new key
    if (url || R && !R.getContext().isContextLost()) cache.set(next, url);   // no picture with a working renderer = nothing to draw; no renderer = try again later
    mark(imgs, url ? '' : 'fail'); imgs.forEach(im => { if (url) { im.src = url; im.classList.add('on'); } }); return true; }
  function pump() { if (busy || !wanted.size) return; busy = true;
    (window.requestIdleCallback || (f => setTimeout(() => f({timeRemaining: () => 0}), 30)))(dl => { busy = false;
      let n = 0; while (one() && ++n < 6 && dl.timeRemaining() > 12); pump(); }, {timeout: 250}); }
  function want(img) { const d = WP.def(img.dataset.icon); if (!d) return; const k = keyOf(d);
    if (cache.has(k) && cache.get(k)) { img.src = cache.get(k); img.classList.add('on'); mark([img], ''); return; }
    if (cache.has(k)) { mark([img], 'fail'); return; }
    if (!wanted.has(k)) wanted.set(k, []); if (!wanted.get(k).includes(img)) wanted.get(k).push(img); pump(); }
  // every img[data-icon] in root is queued; the ones scrolled into view jump the queue
  let root0 = null;
  function redo() { if (root0 && root0.isConnected) watch(root0); }
  function watch(root) { root0 = root; preload(); if (io) io.disconnect(); vis.clear(); wanted.clear(); const imgs = root.querySelectorAll('img[data-icon]');
    if ('IntersectionObserver' in window) { io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) vis.add(e.target); else vis.delete(e.target); }), {root, rootMargin: '160px'});
      imgs.forEach(im => io.observe(im)); }
    imgs.forEach(want); }
  // art that came in / a new planet theme: pictures that had no art yet are tried again
  function retry() { for (const [k, v] of cache) if (v == null) cache.delete(k); }
  if (typeof EnvKits !== 'undefined' && EnvKits.onLoad) EnvKits.onLoad(() => { retry(); artWait.splice(0).forEach(want); });
  /* every art pack the tiles use, loaded ONE after another in the background once the painter is open (and the planet's
     own art is in, so no extra planet rebuilds), so the pictures fill in without waiting for each tile to scroll into view
     (Daniel 2026-12-26: "quite a few of them dont have icons"). Packs a tile on screen waits for go first (need()). After
     every pack, loaded or failed, the waiting tiles are tried again: a failed pack's tiles show "!" instead of spinning. */
  let todo = [], loading = false, held = false, flushT = 0;
  const anyLoading = () => Object.keys(EnvKits.FILES || {}).some(k => EnvKits.state(k) === 0);   // the planet waits on a pack still coming
  function need(kits) { kits.slice().reverse().forEach(k => { const i = todo.indexOf(k); if (i >= 0) todo.splice(i, 1); todo.unshift(k); }); step(); }
  function step() { if (loading || held || typeof EnvKits === 'undefined') return;
    if (world && world.kitWait && anyLoading()) { held = true; setTimeout(() => { held = false; step(); }, 600); return; }   // the planet's art first
    let k; while ((k = todo.shift()) != null && EnvKits.state(k) != null);   // skip packs loaded / loading / failed already
    if (k == null) { if (artWait.length && !flushT) flushT = setTimeout(() => { flushT = 0; flush(); }, 400); return; }
    const next = () => { if (!loading) return; loading = false; flush(); setTimeout(step, 30); };
    loading = true; const p = EnvKits.loadKits([k], next); if (p && p.catch) p.catch(next); }
  function flush() { retry(); artWait.splice(0).forEach(want); }
  function preload() { if (typeof EnvKits === 'undefined' || preload.done) return; preload.done = true; const s = new Set();
    WP.catalog().forEach(d => (d.kits || []).forEach(k => s.add(k))); todo.push(...[...s].filter(k => !todo.includes(k))); step(); }
  return {watch, retry, draw, cache, preload, stats: () => ({queued: wanted.size, busy, waiting: artWait.length})};
})();
